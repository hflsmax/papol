use crate::data::{declared_schema_version, BlobKind, LocalStore, RemoteChange};
use crate::limits::value as app_limit;
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::VecDeque;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

/// Where the verdict is kept between launches, so a window opened offline
/// still says what the server last said rather than starting hopeful.
pub(crate) const COMPATIBILITY_KEY: &str = "client_compatibility";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FailureKind {
    Transient,
    Permanent,
    /// This build is older than the server will speak to. Not transient —
    /// retrying cannot help — and not permanent in the per-mutation sense
    /// either: nothing is wrong with the work, so it stays in the outbox
    /// for a version that can send it.
    Incompatible,
}

#[derive(Debug)]
struct SyncFailure {
    kind: FailureKind,
    message: String,
}

impl SyncFailure {
    fn transient(error: impl ToString) -> Self {
        Self {
            kind: FailureKind::Transient,
            message: error.to_string(),
        }
    }

    fn permanent(error: impl ToString) -> Self {
        Self {
            kind: FailureKind::Permanent,
            message: error.to_string(),
        }
    }
}

pub struct Coordinator {
    client: Client,
    gate: Mutex<()>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SyncResult {
    pub pushed: usize,
    pub pulled: usize,
    pub cursor: i64,
    /// Files the account names that the server answered it does not hold.
    pub unavailable_files: usize,
}

/// Which way a sync goes. A push alone publishes what a server action is
/// about to refer to; a pull alone reconciles without sending anything,
/// which is what a manual-mode replica does in the background.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SyncMode {
    #[default]
    Full,
    Push,
    Pull,
}

#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct ReconcileOptions {
    pub retry_blocked: bool,
    pub mode: SyncMode,
}

/// The four stages of a sync, in the order they run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SyncPhase {
    Uploading,
    Snapshot,
    Pulling,
    Downloading,
}

impl SyncPhase {
    fn index(self) -> usize {
        self as usize
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct SyncProgress {
    pub phase: SyncPhase,
    /// Items finished in this phase: mutations, pull pages or files.
    pub completed: usize,
    /// Items in this phase, when known in advance. Pull pages are not.
    pub total: Option<usize>,
    /// Whole-sync progress in [0, 1]. Each phase is an equal quarter, so the
    /// value only moves forward even when a later phase discovers more work.
    pub fraction: f64,
    /// Bytes sent and received during this sync.
    pub bytes: u64,
    pub bytes_per_second: f64,
}

const SPEED_WINDOW: Duration = Duration::from_secs(3);
const REPORT_INTERVAL: Duration = Duration::from_millis(100);
/// A connection can die mid-body on a network blip or handoff. The sync
/// routes are idempotent reads, so a fresh request is always safe; only
/// after this many attempts does one transfer take the whole sync down.
const TRANSFER_ATTEMPTS: usize = 3;
const RETRY_PAUSE: Duration = Duration::from_secs(1);

/// Counts transferred bytes and reports throttled progress for one sync.
struct Meter<'a> {
    report: &'a (dyn Fn(SyncProgress) + Send + Sync),
    phase: SyncPhase,
    completed: usize,
    total: Option<usize>,
    /// Progress through the item currently transferring, from Content-Length.
    item_fraction: f64,
    fraction: f64,
    bytes: u64,
    samples: VecDeque<(Instant, u64)>,
    last_report: Option<Instant>,
}

impl<'a> Meter<'a> {
    fn new(report: &'a (dyn Fn(SyncProgress) + Send + Sync)) -> Self {
        Self {
            report,
            phase: SyncPhase::Uploading,
            completed: 0,
            total: None,
            item_fraction: 0.0,
            fraction: 0.0,
            bytes: 0,
            samples: VecDeque::from([(Instant::now(), 0)]),
            last_report: None,
        }
    }

    fn begin(&mut self, phase: SyncPhase, total: Option<usize>) {
        self.phase = phase;
        self.completed = 0;
        self.total = total;
        self.item_fraction = 0.0;
        self.emit(true);
    }

    fn transferred(&mut self, bytes: u64, item_fraction: Option<f64>) {
        self.bytes += bytes;
        if let Some(fraction) = item_fraction {
            self.item_fraction = fraction.clamp(0.0, 1.0);
        }
        self.emit(false);
    }

    fn item_done(&mut self) {
        self.completed += 1;
        self.item_fraction = 0.0;
        self.emit(true);
    }

    fn finish(&mut self) {
        self.fraction = 1.0;
        self.emit(true);
    }

    fn bytes_per_second(&mut self, now: Instant) -> f64 {
        self.samples.push_back((now, self.bytes));
        while self.samples.len() > 2 && now.duration_since(self.samples[0].0) > SPEED_WINDOW {
            self.samples.pop_front();
        }
        let (since, bytes) = self.samples[0];
        let elapsed = now.duration_since(since).as_secs_f64();
        if elapsed < 0.2 {
            return 0.0;
        }
        (self.bytes - bytes) as f64 / elapsed
    }

    fn emit(&mut self, force: bool) {
        let now = Instant::now();
        if !force
            && self
                .last_report
                .is_some_and(|last| now.duration_since(last) < REPORT_INTERVAL)
        {
            return;
        }
        self.last_report = Some(now);
        let phase_fraction = match self.total {
            Some(0) => 1.0,
            Some(total) => ((self.completed as f64 + self.item_fraction) / total as f64).min(1.0),
            None => 0.0,
        };
        let overall = (self.phase.index() as f64 + phase_fraction) / 4.0;
        self.fraction = self.fraction.max(overall);
        let bytes_per_second = self.bytes_per_second(now);
        (self.report)(SyncProgress {
            phase: self.phase,
            completed: self.completed,
            total: self.total.map(|total| total.max(self.completed)),
            fraction: self.fraction,
            bytes: self.bytes,
            bytes_per_second,
        });
    }
}

/// Reads a response body chunk by chunk so the meter sees bytes as they
/// arrive rather than once the whole file is in memory.
async fn read_body(
    mut response: reqwest::Response,
    meter: &mut Meter<'_>,
) -> Result<Vec<u8>, reqwest::Error> {
    let length = response.content_length().filter(|length| *length > 0);
    let mut body = Vec::with_capacity(length.unwrap_or(0).min(64 << 20) as usize);
    while let Some(chunk) = response.chunk().await? {
        body.extend_from_slice(&chunk);
        meter.transferred(
            chunk.len() as u64,
            length.map(|length| body.len() as f64 / length as f64),
        );
    }
    Ok(body)
}

/// The server's answer to where a file's bytes go (cloudflare/src/files.ts).
#[derive(Deserialize)]
struct UploadAddress {
    stored: bool,
    #[serde(default)]
    url: String,
    #[serde(default)]
    headers: std::collections::HashMap<String, String>,
}

#[derive(Deserialize)]
struct PushResponse {
    rows: Vec<Map<String, Value>>,
    #[serde(default)]
    conflicts: Vec<Value>,
    #[serde(default)]
    aliases: Map<String, Value>,
}

#[derive(Deserialize)]
struct PullResponse {
    cursor: i64,
    has_more: bool,
    changes: Vec<RemoteChange>,
}

#[derive(Deserialize)]
struct SnapshotResponse {
    rows: Vec<Map<String, Value>>,
    /// Where the change log stood when the rows were read.
    cursor: i64,
}

impl Coordinator {
    pub fn new() -> Result<Self, String> {
        // The schema this build was compiled for goes on every request; the
        // server compares it with its own and answers 426 to any other. The
        // release version is recorded beside the client's cursor, so who runs
        // what can be read off the table.
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert(
            "X-Papol-Schema",
            reqwest::header::HeaderValue::from_str(&declared_schema_version().to_string())
                .map_err(|error| error.to_string())?,
        );
        let client = Client::builder()
            .default_headers(headers)
            .user_agent(concat!("Papol macOS/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_millis(app_limit(
                "timeouts_ms",
                "sync_connect",
            )))
            // No whole-request deadline: a first sync honestly takes as long
            // as its papers do, and a deadline would fail the same large
            // blob on every attempt. A transfer that keeps moving is
            // healthy; the read timeout is what catches a stalled one.
            .read_timeout(Duration::from_millis(app_limit("timeouts_ms", "sync_read")))
            .build()
            .map_err(|error| error.to_string())?;
        Ok(Self {
            client,
            gate: Mutex::new(()),
        })
    }

    pub async fn synchronize(
        &self,
        store: &LocalStore,
        account_uuid: &str,
        backend_url: &str,
        token: &str,
    ) -> Result<SyncResult, String> {
        let ignore = |_: SyncProgress| {};
        self.synchronize_with_progress(
            store,
            account_uuid,
            backend_url,
            token,
            ReconcileOptions::default(),
            &ignore,
        )
        .await
    }

    async fn push_pending(
        &self,
        store: &LocalStore,
        account_uuid: &str,
        backend: &Url,
        token: &str,
        meter: &mut Meter<'_>,
    ) -> Result<usize, String> {
        meter.begin(
            SyncPhase::Uploading,
            Some(store.pending_count(account_uuid)?),
        );
        let mut pushed = 0;
        while let Some(mutation) = store.next_outbox(account_uuid)? {
            let attempted: Result<PushResponse, SyncFailure> = async {
                for change in &mutation.changes {
                    let Some(sha256) = change.values.get("sha256").and_then(Value::as_str) else {
                        continue;
                    };
                    // The bytes go into the bucket by the address the server
                    // gives — the bucket's own door, with the headers it lists
                    // and no credential of ours — or nowhere, when the server
                    // says it holds them already. The row that names them is
                    // pushed after.
                    let kind = if change.table == "papers" {
                        BlobKind::Paper
                    } else {
                        BlobKind::BoardFile
                    };
                    let bytes = store.read_blob(sha256).map_err(SyncFailure::permanent)?;
                    let mime = change
                        .values
                        .get("mime_type")
                        .and_then(Value::as_str)
                        .unwrap_or(match kind {
                            BlobKind::Paper => "application/pdf",
                            BlobKind::BoardFile => "application/octet-stream",
                        });
                    let name = change
                        .values
                        .get("original_filename")
                        .and_then(Value::as_str)
                        .unwrap_or(match kind {
                            BlobKind::Paper => "paper.pdf",
                            BlobKind::BoardFile => "file",
                        });
                    let address = self
                        .upload_address(backend, token, kind, sha256, bytes.len(), name, mime)
                        .await?;
                    if address.stored {
                        continue;
                    }
                    let size = bytes.len() as u64;
                    let url = backend
                        .join(address.url.trim_start_matches('/'))
                        .map_err(SyncFailure::transient)?;
                    let mut request = self.client.put(url).body(bytes);
                    for (header, value) in &address.headers {
                        request = request.header(header.as_str(), value.as_str());
                    }
                    let uploaded = request.send().await.map_err(SyncFailure::transient)?;
                    if !uploaded.status().is_success() {
                        return Err(http_error(uploaded).await);
                    }
                    meter.transferred(size, None);
                }
                let url = backend
                    .join("api/sync/push")
                    .map_err(SyncFailure::transient)?;
                let body = serde_json::to_vec(&mutation).map_err(SyncFailure::permanent)?;
                let size = body.len() as u64;
                let response = self
                    .client
                    .post(url)
                    .bearer_auth(token)
                    .header(reqwest::header::CONTENT_TYPE, "application/json")
                    .body(body)
                    .send()
                    .await
                    .map_err(SyncFailure::transient)?;
                if !response.status().is_success() {
                    return Err(http_error(response).await);
                }
                meter.transferred(size, None);
                let body = read_body(response, meter)
                    .await
                    .map_err(SyncFailure::transient)?;
                serde_json::from_slice(&body).map_err(SyncFailure::transient)
            }
            .await;
            let result = match attempted {
                Ok(result) => result,
                Err(failure) => {
                    if failure.kind == FailureKind::Incompatible {
                        // The mutation is untouched: it is this program the
                        // server refused, not the user's work.
                        store.set_local_setting(COMPATIBILITY_KEY, "incompatible")?;
                        return Err(failure.message);
                    }
                    let blocked = failure.kind == FailureKind::Permanent;
                    store.record_outbox_error(
                        account_uuid,
                        mutation.local_sequence,
                        &failure.message,
                        blocked,
                    )?;
                    if blocked {
                        continue;
                    }
                    return Err(failure.message);
                }
            };
            store
                .accept_push(
                    account_uuid,
                    mutation.local_sequence,
                    result.rows,
                    result.conflicts,
                    result.aliases,
                )
                .map_err(|error| format!("Applying pushed rows failed: {error}"))?;
            pushed += 1;
            meter.item_done();
        }
        Ok(pushed)
    }

    pub(crate) async fn synchronize_with_progress(
        &self,
        store: &LocalStore,
        account_uuid: &str,
        backend_url: &str,
        token: &str,
        options: ReconcileOptions,
        report: &(dyn Fn(SyncProgress) + Send + Sync),
    ) -> Result<SyncResult, String> {
        let _guard = self.gate.lock().await;
        let backend = validated_backend(backend_url)?;
        if token.trim().is_empty() {
            return Err("Sync requires a signed-in account".into());
        }
        if options.retry_blocked && options.mode != SyncMode::Pull {
            store.retry_blocked_outbox(account_uuid)?;
        }
        let mut meter = Meter::new(report);
        let pushed = if options.mode == SyncMode::Pull {
            0
        } else {
            self.push_pending(store, account_uuid, &backend, token, &mut meter)
                .await?
        };
        if options.mode == SyncMode::Push {
            meter.finish();
            return Ok(SyncResult {
                pushed,
                pulled: 0,
                cursor: store.pull_cursor(account_uuid)?,
                unavailable_files: 0,
            });
        }

        // When uploads are enabled, push first so aliases can collapse a
        // copy made offline into the one the service already holds for
        // that paper, before a snapshot introduces it. Pull-only reconciliation leaves the outbox
        // untouched; snapshot application already preserves pending rows.
        meter.begin(SyncPhase::Snapshot, Some(1));
        let snapshot_url = backend
            .join("api/sync/snapshot")
            .map_err(|error| error.to_string())?;
        let snapshot = match self.fetch(&snapshot_url, Some(token), &mut meter).await {
            Ok((_, body)) => body,
            Err(failure) => {
                // The snapshot is gated like the pull, and an empty outbox
                // means it answers first: without this, an outdated build
                // with nothing to push would never learn it is outdated.
                if failure.kind == FailureKind::Incompatible {
                    store.set_local_setting(COMPATIBILITY_KEY, "incompatible")?;
                }
                return Err(failure.message);
            }
        };
        let snapshot: SnapshotResponse =
            serde_json::from_slice(&snapshot).map_err(|error| error.to_string())?;
        store
            .apply_snapshot(account_uuid, snapshot.rows, snapshot.cursor)
            .map_err(|error| format!("Applying snapshot failed: {error}"))?;
        meter.item_done();

        meter.begin(SyncPhase::Pulling, None);
        let mut pulled = 0;
        let mut cursor = store.pull_cursor(account_uuid)?;
        let client_uuid = store.client_uuid()?;
        loop {
            let mut url = backend
                .join("api/sync/pull")
                .map_err(|error| error.to_string())?;
            url.query_pairs_mut()
                .append_pair("cursor", &cursor.to_string())
                .append_pair("client_uuid", &client_uuid)
                .append_pair(
                    "limit",
                    &app_limit("counts", "sync_pull_default").to_string(),
                );
            let page = match self.fetch(&url, Some(token), &mut meter).await {
                Ok((_, body)) => body,
                Err(failure) => {
                    if failure.kind == FailureKind::Incompatible {
                        store.set_local_setting(COMPATIBILITY_KEY, "incompatible")?;
                    }
                    return Err(failure.message);
                }
            };
            let page: PullResponse =
                serde_json::from_slice(&page).map_err(|error| error.to_string())?;
            pulled += page.changes.len();
            cursor = page.cursor;
            store
                .apply_pull(account_uuid, page.changes, cursor)
                .map_err(|error| format!("Applying pull page failed: {error}"))?;
            meter.item_done();
            if !page.has_more {
                break;
            }
        }
        // The server dealt with this build, so whatever it may once have
        // refused it accepts now. Said plainly here rather than left to
        // lapse, so a user who has installed the version that works does
        // not meet yesterday's bar on every launch.
        store.set_local_setting(COMPATIBILITY_KEY, "supported")?;
        // A successful sync is a complete offline replica: hydrate every PDF
        // and board file referenced by the account before reporting success.
        let missing = store.missing_blob_digests(account_uuid)?;
        meter.begin(SyncPhase::Downloading, Some(missing.len()));
        let mut unavailable_files = 0;
        for blob in missing {
            match self
                .download_blob(store, &backend, token, &blob.sha256, &mut meter)
                .await
            {
                Ok(()) => {}
                // The server has answered that it will not give this file,
                // and asking again gets the same answer. Stopping here made
                // every later sync fail at the same file, and left each file
                // after it unfetched for good; so it is counted and passed
                // over, and opening it says what is wrong with it.
                Err(failure) if failure.kind == FailureKind::Permanent => unavailable_files += 1,
                Err(failure) => return Err(failure.message),
            }
            meter.item_done();
        }
        meter.finish();
        Ok(SyncResult {
            pushed,
            pulled,
            cursor,
            unavailable_files,
        })
    }

    pub async fn ensure_blob(
        &self,
        store: &LocalStore,
        backend_url: &str,
        token: &str,
        sha256: &str,
        report: &(dyn Fn(SyncProgress) + Send + Sync),
    ) -> Result<(), String> {
        // Not behind the gate: a reader waiting for one paper would otherwise
        // wait for a whole sync to finish fetching every other one first.
        // Files are stored under their digest by an atomic rename, so this
        // and a sync fetching the same file cannot spoil each other's copy.
        if token.trim().is_empty() {
            return Err("Downloading a file requires a signed-in account".into());
        }
        let backend = validated_backend(backend_url)?;
        let mut meter = Meter::new(report);
        meter.begin(SyncPhase::Downloading, Some(1));
        self.download_blob(store, &backend, token, sha256, &mut meter)
            .await
            .map_err(|failure| failure.message)?;
        meter.item_done();
        meter.finish();
        Ok(())
    }

    /// Where the bytes of a file go: what the server answers when asked
    /// with the file's kind, digest, size, name and type. Either it holds
    /// them already, or here is a PUT to make, with these headers.
    #[allow(clippy::too_many_arguments)]
    async fn upload_address(
        &self,
        backend: &Url,
        token: &str,
        kind: BlobKind,
        sha256: &str,
        size: usize,
        name: &str,
        mime: &str,
    ) -> Result<UploadAddress, SyncFailure> {
        let url = backend
            .join("api/files/upload-address")
            .map_err(SyncFailure::transient)?;
        let body = serde_json::to_vec(&json!({
            "kind": kind.as_str(), "sha256": sha256, "size": size, "name": name, "mime": mime,
        }))
        .map_err(SyncFailure::permanent)?;
        let response = self
            .client
            .post(url)
            .bearer_auth(token)
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .body(body)
            .send()
            .await
            .map_err(SyncFailure::transient)?;
        if !response.status().is_success() {
            return Err(http_error(response).await);
        }
        let body = response.bytes().await.map_err(SyncFailure::transient)?;
        serde_json::from_slice(&body).map_err(SyncFailure::transient)
    }

    /// GETs a URL and reads the whole body, asking again when the
    /// connection dies mid-transfer. An HTTP status is the server's answer
    /// and is returned as it stands; only the transport gets second chances.
    /// The credential goes only where one is given: to Papol's routes, and
    /// never to an address the server presigned.
    async fn fetch(
        &self,
        url: &Url,
        token: Option<&str>,
        meter: &mut Meter<'_>,
    ) -> Result<(Option<String>, Vec<u8>), SyncFailure> {
        let mut failure = None;
        for attempt in 0..TRANSFER_ATTEMPTS {
            if attempt > 0 {
                tokio::time::sleep(RETRY_PAUSE).await;
            }
            let mut request = self.client.get(url.clone());
            if let Some(token) = token {
                request = request.bearer_auth(token);
            }
            let response = match request.send().await {
                Ok(response) => response,
                Err(error) => {
                    failure = Some(SyncFailure::transient(error));
                    continue;
                }
            };
            if !response.status().is_success() {
                return Err(http_error(response).await);
            }
            let mime = response
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|value| value.to_str().ok())
                .map(str::to_owned);
            match read_body(response, meter).await {
                Ok(body) => return Ok((mime, body)),
                Err(error) => failure = Some(SyncFailure::transient(error)),
            }
        }
        Err(failure.expect("every attempt records its failure"))
    }

    /// One file into the local store, from the Worker's route by digest,
    /// with the credential: the bucket has no address of its own.
    async fn download_blob(
        &self,
        store: &LocalStore,
        backend: &Url,
        token: &str,
        sha256: &str,
        meter: &mut Meter<'_>,
    ) -> Result<(), SyncFailure> {
        let url = backend
            .join(&format!("api/sync/blobs/{sha256}"))
            .map_err(SyncFailure::transient)?;
        let (mime, bytes) = self.fetch(&url, Some(token), meter).await?;
        store
            .import_remote_blob(sha256, &bytes, mime)
            .map_err(SyncFailure::transient)
    }
}

fn validated_backend(value: &str) -> Result<Url, String> {
    let normalized = format!("{}/", value.trim_end_matches('/'));
    let url = Url::parse(&normalized).map_err(|_| "Backend URL is invalid")?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Backend must be an http or https origin without credentials".into());
    }
    Ok(url)
}

async fn http_error(response: reqwest::Response) -> SyncFailure {
    let status = response.status();
    let detail = response.text().await.unwrap_or_default();
    let message = if detail.is_empty() {
        format!("Sync server returned {status}")
    } else {
        format!("Sync server returned {status}: {detail}")
    };
    SyncFailure {
        kind: classify_status(status.as_u16()),
        message,
    }
}

fn classify_status(status: u16) -> FailureKind {
    match status {
        // A payload rejected for size will not become valid by retrying it.
        // Block that one mutation so unrelated work can continue syncing.
        400 | 403 | 404 | 409 | 413 | 422 => FailureKind::Permanent,
        // Everything unrecognized is retried, so this has to be named
        // explicitly: left to the fallback, a build the server has stopped
        // speaking to would retry for as long as it was open, and its
        // user would never be told why nothing was arriving.
        426 => FailureKind::Incompatible,
        _ => FailureKind::Transient,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::DataChange;
    use crate::sync::fake_server::{bounded, FakeServer, Reply, Request};
    use serde_json::{json, Map};
    use uuid::Uuid;

    #[test]
    fn a_build_the_server_refuses_is_not_retried_forever() {
        // The fallback arm retries, so an unnamed 426 would spin silently
        // for as long as the app stayed open.
        assert_eq!(FailureKind::Incompatible, classify_status(426));
        assert_eq!(FailureKind::Transient, classify_status(425));
        assert_eq!(FailureKind::Transient, classify_status(500));
        // And it is not one more rejected payload: the work is fine.
        assert_ne!(FailureKind::Permanent, classify_status(426));
    }

    #[test]
    fn backend_url_is_constrained_to_http_origins() {
        assert!(validated_backend("https://example.test/papol").is_ok());
        assert!(validated_backend("file:///tmp/server").is_err());
        assert!(validated_backend("https://user:secret@example.test").is_err());
    }

    #[test]
    fn backend_url_keeps_a_mounted_api_prefix_when_joining_sync_routes() {
        let backend = validated_backend("https://example.test/papol").unwrap();
        assert_eq!(
            backend.join("api/sync/snapshot").unwrap().as_str(),
            "https://example.test/papol/api/sync/snapshot",
        );
        let root = validated_backend("https://example.test").unwrap();
        assert_eq!(
            root.join("api/sync/snapshot").unwrap().as_str(),
            "https://example.test/api/sync/snapshot",
        );
    }

    #[test]
    fn progress_advances_through_phases_and_counts_bytes() {
        let reports = std::sync::Mutex::new(Vec::new());
        let record = |progress: SyncProgress| reports.lock().unwrap().push(progress);
        let mut meter = Meter::new(&record);
        meter.begin(SyncPhase::Uploading, Some(2));
        meter.item_done();
        meter.begin(SyncPhase::Downloading, Some(4));
        meter.transferred(1000, Some(0.5));
        meter.item_done();
        meter.begin(SyncPhase::Pulling, None);
        meter.finish();

        let reports = reports.into_inner().unwrap();
        let uploaded = &reports[1];
        assert_eq!(uploaded.completed, 1);
        assert_eq!(uploaded.fraction, 0.125);
        let downloaded = reports
            .iter()
            .find(|progress| progress.phase == SyncPhase::Downloading && progress.completed == 1)
            .unwrap();
        assert_eq!(downloaded.bytes, 1000);
        assert_eq!(downloaded.total, Some(4));
        assert_eq!(downloaded.fraction, 0.8125);
        assert!(reports
            .windows(2)
            .all(|pair| pair[0].fraction <= pair[1].fraction));
        assert_eq!(reports.last().unwrap().fraction, 1.0);
    }

    #[test]
    fn retryability_uses_structured_http_status_not_rendered_text() {
        assert_eq!(FailureKind::Permanent, classify_status(422));
        assert_eq!(FailureKind::Permanent, classify_status(403));
        assert_eq!(FailureKind::Permanent, classify_status(409));
        assert_eq!(FailureKind::Permanent, classify_status(413));
        assert_eq!(FailureKind::Transient, classify_status(503));
    }

    fn open_store(directory: &tempfile::TempDir) -> LocalStore {
        LocalStore::open(&directory.path().join("papol.sqlite3")).unwrap()
    }

    fn board_change(uuid: &str, name: &str) -> DataChange {
        DataChange {
            table: "boards".into(),
            uuid: uuid.into(),
            operation: "upsert".into(),
            values: Map::from_iter([("name".into(), json!(name))]),
        }
    }

    fn board_row(uuid: &str, name: &str) -> Value {
        json!({
            "table": "boards", "uuid": uuid, "user_uuid": "7",
            "shelf_uuid": null, "name": name, "description": null,
            "created_at": "2026-09-12T00:00:00Z",
            "updated_at": "2026-09-12T00:00:00Z",
            "revision": 1, "deleted_at": null
        })
    }

    fn empty_pull() -> Reply {
        Reply::ok(json!({"cursor": 1, "has_more": false, "changes": []}))
    }

    /// A board and a file on it, queued as one mutation, with the file's
    /// bytes held locally the way an offline import leaves them.
    fn queue_board_file(store: &LocalStore, bytes: &[u8]) -> String {
        let blob = store.import_blob(bytes, None).unwrap();
        let board_uuid = Uuid::new_v4().to_string();
        store
            .mutate(
                "7",
                vec![
                    board_change(&board_uuid, "Files"),
                    DataChange {
                        table: "board_items".into(),
                        uuid: Uuid::new_v4().to_string(),
                        operation: "upsert".into(),
                        values: Map::from_iter([
                            ("board_uuid".into(), json!(board_uuid)),
                            ("kind".into(), json!("file")),
                            ("sha256".into(), json!(blob.sha256)),
                        ]),
                    },
                ],
            )
            .unwrap();
        blob.sha256
    }

    async fn push_only(
        coordinator: &Coordinator,
        store: &LocalStore,
        server: &FakeServer,
    ) -> Result<SyncResult, String> {
        let report = |_: SyncProgress| {};
        coordinator
            .synchronize_with_progress(
                store,
                "7",
                &server.url(),
                "token",
                ReconcileOptions {
                    retry_blocked: false,
                    mode: SyncMode::Push,
                },
                &report,
            )
            .await
    }

    fn position(requests: &[Request], method: &str, path: &str) -> usize {
        requests
            .iter()
            .position(|request| request.is(method, path))
            .unwrap_or_else(|| panic!("no {method} {path} was sent"))
    }

    fn order(server: &FakeServer) -> Vec<(String, String)> {
        server
            .requests()
            .into_iter()
            .map(|request| (request.method, request.path))
            .collect()
    }

    fn call(method: &str, path: &str) -> (String, String) {
        (method.into(), path.into())
    }

    #[tokio::test]
    async fn a_body_cut_mid_transfer_costs_one_attempt_not_the_sync() {
        bounded(async {
            let server = FakeServer::start();
            server
                .replies(
                    "GET",
                    "/api/sync/snapshot",
                    vec![
                        Reply::cut_short(json!({"rows": [], "cursor": 0})),
                        Reply::ok(json!({"rows": [], "cursor": 0})),
                    ],
                )
                .reply("GET", "/api/sync/pull", empty_pull());

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            let coordinator = Coordinator::new().unwrap();
            coordinator
                .synchronize(&store, "7", &server.url(), "token")
                .await
                .unwrap();

            assert_eq!(
                order(&server),
                [
                    call("GET", "/api/sync/snapshot"),
                    call("GET", "/api/sync/snapshot"),
                    call("GET", "/api/sync/pull"),
                ]
            );
        })
        .await
    }

    #[tokio::test]
    async fn a_refused_snapshot_records_the_incompatible_verdict() {
        bounded(async {
            let server = FakeServer::start();
            server.reply(
                "GET",
                "/api/sync/snapshot",
                Reply::json(426, json!({"detail": "Papol needs an update"})),
            );

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            let coordinator = Coordinator::new().unwrap();
            let error = coordinator
                .synchronize(&store, "7", &server.url(), "token")
                .await
                .unwrap_err();

            assert!(error.contains("426"));
            assert_eq!(
                store.local_setting(COMPATIBILITY_KEY).unwrap().as_deref(),
                Some("incompatible")
            );
            assert_eq!(order(&server), [call("GET", "/api/sync/snapshot")]);
        })
        .await
    }

    #[tokio::test]
    async fn pull_only_reconciliation_leaves_pending_uploads_in_the_outbox() {
        bounded(async {
            let server = FakeServer::start();
            server
                .reply(
                    "GET",
                    "/api/sync/snapshot",
                    Reply::ok(json!({"rows": [], "cursor": 0})),
                )
                .reply("GET", "/api/sync/pull", empty_pull());

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            store
                .mutate(
                    "7",
                    vec![board_change(&Uuid::new_v4().to_string(), "Pending upload")],
                )
                .unwrap();
            let coordinator = Coordinator::new().unwrap();
            let report = |_: SyncProgress| {};
            let result = coordinator
                .synchronize_with_progress(
                    &store,
                    "7",
                    &server.url(),
                    "token",
                    ReconcileOptions {
                        retry_blocked: false,
                        mode: SyncMode::Pull,
                    },
                    &report,
                )
                .await
                .unwrap();

            assert_eq!(result.pushed, 0);
            assert_eq!(
                store.query("7", "sync_status", json!({})).unwrap()["pending"],
                1
            );
            assert_eq!(
                order(&server),
                [
                    call("GET", "/api/sync/snapshot"),
                    call("GET", "/api/sync/pull"),
                ]
            );
            let pull = &server.requests_to("GET", "/api/sync/pull")[0];
            assert!(pull.query.as_deref().unwrap().contains("cursor=0"));
        })
        .await
    }

    #[tokio::test]
    async fn ambiguous_push_is_retried_with_the_same_identity() {
        bounded(async {
            let board_uuid = Uuid::new_v4().to_string();
            let server = FakeServer::start();
            server
                .replies(
                    "POST",
                    "/api/sync/push",
                    vec![
                        // Read, then lost: the server may have applied it.
                        Reply::Hangup,
                        Reply::ok(json!({
                            "rows": [board_row(&board_uuid, "Offline")],
                            "conflicts": []
                        })),
                    ],
                )
                .reply(
                    "GET",
                    "/api/sync/snapshot",
                    Reply::ok(json!({"rows": [], "cursor": 0})),
                )
                .reply("GET", "/api/sync/pull", empty_pull());

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            store
                .mutate("7", vec![board_change(&board_uuid, "Offline")])
                .unwrap();
            let coordinator = Coordinator::new().unwrap();
            assert!(coordinator
                .synchronize(&store, "7", &server.url(), "token")
                .await
                .is_err());
            let failed_status = store.query("7", "sync_status", json!({})).unwrap();
            assert_eq!(failed_status["pending"], 1);
            assert_eq!(failed_status["attempts"], 1);
            assert!(failed_status["outbox_error"].as_str().is_some());
            let result = coordinator
                .synchronize(&store, "7", &server.url(), "token")
                .await
                .unwrap();
            assert_eq!(result.pushed, 1);
            assert_eq!(
                store.query("7", "sync_status", json!({})).unwrap()["pending"],
                0
            );

            assert_eq!(
                order(&server),
                [
                    call("POST", "/api/sync/push"),
                    call("POST", "/api/sync/push"),
                    call("GET", "/api/sync/snapshot"),
                    call("GET", "/api/sync/pull"),
                ]
            );
            let pushes = server.requests_to("POST", "/api/sync/push");
            let (first, second) = (pushes[0].json(), pushes[1].json());
            assert_eq!(first["mutation_uuid"], second["mutation_uuid"]);
            assert_eq!(first["client_uuid"], second["client_uuid"]);
        })
        .await
    }

    #[tokio::test]
    async fn simultaneous_windows_share_one_push_coordinator() {
        bounded(async {
            let board_uuid = Uuid::new_v4().to_string();
            let server = FakeServer::start();
            server
                .reply(
                    "POST",
                    "/api/sync/push",
                    Reply::ok(json!({
                        "rows": [board_row(&board_uuid, "One push")],
                        "conflicts": []
                    })),
                )
                .reply(
                    "GET",
                    "/api/sync/snapshot",
                    Reply::ok(json!({"rows": [], "cursor": 0})),
                )
                .reply("GET", "/api/sync/pull", empty_pull());

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            store
                .mutate("7", vec![board_change(&board_uuid, "One push")])
                .unwrap();
            let coordinator = Coordinator::new().unwrap();
            let backend = server.url();
            let (first, second) = tokio::join!(
                coordinator.synchronize(&store, "7", &backend, "token"),
                coordinator.synchronize(&store, "7", &backend, "token"),
            );
            assert_eq!(first.unwrap().pushed + second.unwrap().pushed, 1);
            assert_eq!(server.count("POST", "/api/sync/push"), 1);
            assert_eq!(server.count("GET", "/api/sync/pull"), 2);
            assert_eq!(server.count("GET", "/api/sync/snapshot"), 2);
            assert_eq!(server.requests().len(), 5);
        })
        .await
    }

    #[tokio::test]
    async fn a_board_file_goes_to_the_address_the_server_gives_before_its_row_is_pushed() {
        bounded(async {
            let bytes = b"a board file, offline until now".to_vec();
            let server = FakeServer::start();
            // The bucket's own door, as a presigned address: absolute, with
            // its signature in the query and the headers it was signed with.
            let bucket = format!(
                "{}/bucket/board-files/object?X-Amz-Signature=signed",
                server.url()
            );
            server
                .reply(
                    "POST",
                    "/api/files/upload-address",
                    Reply::ok(json!({
                        "stored": false,
                        "file_path": "board-files/object",
                        "url": bucket,
                        "headers": {
                            "content-type": "application/octet-stream",
                            "x-amz-checksum-sha256": "signed-checksum"
                        }
                    })),
                )
                .reply("PUT", "/bucket/board-files/object", Reply::ok(json!({})))
                .reply(
                    "POST",
                    "/api/sync/push",
                    Reply::ok(json!({"rows": [], "conflicts": []})),
                );

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            let sha256 = queue_board_file(&store, &bytes);
            let coordinator = Coordinator::new().unwrap();
            let result = push_only(&coordinator, &store, &server).await.unwrap();

            assert_eq!(result.pushed, 1);
            assert_eq!(
                store.query("7", "sync_status", json!({})).unwrap()["pending"],
                0
            );
            let requests = server.requests();
            assert_eq!(requests.len(), 3);
            let asked = position(&requests, "POST", "/api/files/upload-address");
            let put = position(&requests, "PUT", "/bucket/board-files/object");
            let pushed = position(&requests, "POST", "/api/sync/push");
            assert!(asked < put && put < pushed);

            let question = requests[asked].json();
            assert_eq!(question["kind"], "board_file");
            assert_eq!(question["sha256"], sha256.as_str());
            assert_eq!(question["size"], bytes.len());
            assert_eq!(
                requests[asked].header("authorization"),
                Some("Bearer token")
            );

            let upload = &requests[put];
            assert_eq!(upload.body, bytes);
            assert_eq!(upload.query.as_deref(), Some("X-Amz-Signature=signed"));
            assert_eq!(
                upload.header("x-amz-checksum-sha256"),
                Some("signed-checksum")
            );
            assert_eq!(
                upload.header("content-type"),
                Some("application/octet-stream")
            );
            // The bucket is not ours to hand the credential to.
            assert_eq!(upload.header("authorization"), None);

            let push = requests[pushed].json();
            assert!(push["changes"]
                .as_array()
                .unwrap()
                .iter()
                .any(|change| change["table"] == "board_items"
                    && change["values"]["sha256"] == sha256.as_str()));
        })
        .await
    }

    #[tokio::test]
    async fn a_file_the_server_already_holds_is_not_sent_again_but_its_row_is() {
        bounded(async {
            let server = FakeServer::start();
            server
                .reply(
                    "POST",
                    "/api/files/upload-address",
                    Reply::ok(json!({"stored": true, "file_path": "board-files/object"})),
                )
                .reply(
                    "POST",
                    "/api/sync/push",
                    Reply::ok(json!({"rows": [], "conflicts": []})),
                );

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            queue_board_file(&store, b"already in the bucket");
            let coordinator = Coordinator::new().unwrap();
            let result = push_only(&coordinator, &store, &server).await.unwrap();

            assert_eq!(result.pushed, 1);
            assert_eq!(
                order(&server),
                [
                    call("POST", "/api/files/upload-address"),
                    call("POST", "/api/sync/push"),
                ]
            );
        })
        .await
    }

    #[tokio::test]
    async fn a_change_that_names_no_file_asks_for_no_upload_address() {
        bounded(async {
            let board_uuid = Uuid::new_v4().to_string();
            let server = FakeServer::start();
            server.reply(
                "POST",
                "/api/sync/push",
                Reply::ok(json!({
                    "rows": [board_row(&board_uuid, "No files")],
                    "conflicts": []
                })),
            );

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            store
                .mutate("7", vec![board_change(&board_uuid, "No files")])
                .unwrap();
            let coordinator = Coordinator::new().unwrap();
            let result = push_only(&coordinator, &store, &server).await.unwrap();

            assert_eq!(result.pushed, 1);
            assert_eq!(order(&server), [call("POST", "/api/sync/push")]);
        })
        .await
    }

    #[tokio::test]
    async fn a_file_upload_that_fails_keeps_its_row_from_being_pushed() {
        bounded(async {
            let server = FakeServer::start();
            // The Worker's own door, as a local Worker gives it: relative,
            // with the caller's credential among the listed headers.
            server.route("POST", "/api/files/upload-address", |request| {
                let sha256 = request.json()["sha256"].as_str().unwrap().to_owned();
                Reply::ok(json!({
                    "stored": false,
                    "file_path": format!("board-files/{sha256}"),
                    "url": format!("/api/files/board_file/{sha256}"),
                    "headers": {
                        "content-type": "application/octet-stream",
                        "authorization": "Bearer token"
                    }
                }))
            });

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            let sha256 = queue_board_file(&store, b"the bucket is down");
            let upload_path = format!("/api/files/board_file/{sha256}");
            server.reply(
                "PUT",
                &upload_path,
                Reply::json(500, json!({"detail": "bucket unavailable"})),
            );
            let coordinator = Coordinator::new().unwrap();
            let error = push_only(&coordinator, &store, &server).await.unwrap_err();

            assert!(error.contains("500"), "{error}");
            assert_eq!(
                order(&server),
                [
                    call("POST", "/api/files/upload-address"),
                    call("PUT", &upload_path),
                ]
            );
            let upload = &server.requests_to("PUT", &upload_path)[0];
            assert_eq!(upload.header("authorization"), Some("Bearer token"));
            // A failed upload is worth trying again: the mutation waits in
            // the outbox with its error rather than being blocked.
            let status = store.query("7", "sync_status", json!({})).unwrap();
            assert_eq!(status["pending"], 1);
            assert_eq!(status["attempts"], 1);
            assert!(status["outbox_error"].as_str().unwrap().contains("500"));
        })
        .await
    }

    fn digest(bytes: &[u8]) -> String {
        use sha2::{Digest, Sha256};
        hex::encode(Sha256::digest(bytes))
    }

    /// A snapshot of one board holding a file card for each digest.
    fn snapshot_with_files(digests: &[&str]) -> Reply {
        let board_uuid = Uuid::new_v4().to_string();
        let mut rows = vec![board_row(&board_uuid, "Files")];
        for sha256 in digests {
            rows.push(json!({
                "table": "board_items", "uuid": Uuid::new_v4().to_string(),
                "board_uuid": board_uuid, "kind": "file", "sha256": sha256,
                "created_at": "2026-09-12T00:00:00Z",
                "updated_at": "2026-09-12T00:00:00Z",
                "revision": 1, "deleted_at": null
            }));
        }
        Reply::ok(json!({"rows": rows, "cursor": 1}))
    }

    #[tokio::test]
    async fn a_file_the_server_does_not_hold_costs_neither_the_sync_nor_the_files_after_it() {
        bounded(async {
            // Files are fetched in the order of their digests, so the one
            // the server lacks is given the lowest and is asked for first.
            let held = b"a picture the bucket still has";
            let held_sha256 = digest(held);
            let lost_sha256 = "0".repeat(64);
            let server = FakeServer::start();
            server
                .reply(
                    "GET",
                    "/api/sync/snapshot",
                    snapshot_with_files(&[&lost_sha256, &held_sha256]),
                )
                .reply("GET", "/api/sync/pull", empty_pull())
                .reply(
                    "GET",
                    &format!("/api/sync/blobs/{lost_sha256}"),
                    Reply::json(404, json!({"detail": "Blob not found"})),
                )
                .reply(
                    "GET",
                    &format!("/api/sync/blobs/{held_sha256}"),
                    Reply::Respond {
                        status: 200,
                        body: held.to_vec(),
                    },
                );

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            let coordinator = Coordinator::new().unwrap();
            let result = coordinator
                .synchronize(&store, "7", &server.url(), "token")
                .await
                .unwrap();

            assert_eq!(result.unavailable_files, 1);
            assert_eq!(store.read_blob(&held_sha256).unwrap(), held);
            assert!(!store.has_blob(&lost_sha256));
        })
        .await
    }

    #[tokio::test]
    async fn a_file_that_cannot_be_reached_still_fails_the_sync() {
        bounded(async {
            let sha256 = "0".repeat(64);
            let server = FakeServer::start();
            server
                .reply("GET", "/api/sync/snapshot", snapshot_with_files(&[&sha256]))
                .reply("GET", "/api/sync/pull", empty_pull())
                .reply(
                    "GET",
                    &format!("/api/sync/blobs/{sha256}"),
                    Reply::json(503, json!({"detail": "bucket unavailable"})),
                );

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            let coordinator = Coordinator::new().unwrap();
            let error = coordinator
                .synchronize(&store, "7", &server.url(), "token")
                .await
                .unwrap_err();

            assert!(error.contains("503"), "{error}");
        })
        .await
    }

    #[tokio::test]
    async fn one_file_is_fetched_without_waiting_for_a_sync_to_finish() {
        bounded(async {
            let bytes = b"the paper a reader is waiting for";
            let sha256 = digest(bytes);
            let server = FakeServer::start();
            server.reply(
                "GET",
                &format!("/api/sync/blobs/{sha256}"),
                Reply::Respond {
                    status: 200,
                    body: bytes.to_vec(),
                },
            );

            let directory = tempfile::tempdir().unwrap();
            let store = open_store(&directory);
            let coordinator = Coordinator::new().unwrap();
            // A sync holds the gate for as long as it runs.
            let _syncing = coordinator.gate.lock().await;
            let report = |_: SyncProgress| {};
            coordinator
                .ensure_blob(&store, &server.url(), "token", &sha256, &report)
                .await
                .unwrap();

            assert_eq!(store.read_blob(&sha256).unwrap(), bytes);
        })
        .await
    }
}
