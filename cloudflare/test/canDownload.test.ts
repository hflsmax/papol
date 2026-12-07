// A paper whose uploader asked that nobody else download its PDF: who
// may say so, who is told what, and every place the file is handed over.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { call, mutation, ok, pushed, register, row, sha256, uuid, type Account, type Json } from "./helpers";

async function stored(bytes: string): Promise<string> {
  const digest = await sha256(bytes);
  await env.FILES.put(`uploads/${digest}.pdf`, bytes, { httpMetadata: { contentType: "application/pdf" } });
  return digest;
}

const saved = (account: Account, digest: string, extra: Json = {}) =>
  ok("POST", "/api/papers", { headers: account.headers, json: { title: "Shown, not handed on", file_path: `${digest}.pdf`, ...extra } });

// The files a data export lists, read out of its tar by name.
async function exportedFiles(account: Account): Promise<string[]> {
  const response = await call("GET", "/api/auth/export", { headers: account.headers });
  const text = new TextDecoder().decode(new Uint8Array(await response.arrayBuffer()));
  const start = text.indexOf("[", text.indexOf("/files.json"));
  // files.json is the one entry that is a JSON list of { path, url, size }.
  return [...text.slice(start).matchAll(/"path": "([^"]+)"/g)].map((found) => found[1]);
}

describe("a PDF its uploader asked not to be downloaded", () => {
  it("is the uploader's to download and nobody else's, and stays withheld", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    const digest = await stored("%PDF-1.4 a chapter under copyright");
    const name = digest.slice(0, 32);

    const mine = await saved(ada, digest, { can_download: false });
    expect(mine).toMatchObject({ can_download: false, uploaded_by_me: true, i_can_download: true });
    expect(await row("SELECT can_download, uploaded_by FROM papers WHERE sha256 = ?", digest)).toEqual({ can_download: 0, uploaded_by: ada.uuid });

    // Anyone may open it and take it into their nook; none of them may leave with the file.
    const theirs = await ok("POST", `/api/papers/${name}/add-to-nook`, { headers: grace.headers });
    expect(theirs).toMatchObject({ can_download: false, uploaded_by_me: false, i_can_download: false });
    expect(await ok("GET", `/api/viewer/${digest}`, { headers: grace.headers })).toMatchObject({ i_can_download: false });
    expect(await ok("GET", `/api/papers/${name}/download`, { headers: grace.headers })).toEqual({ can_download: false, uploaded_by_me: false, i_can_download: false, file_url: null });
    expect(await ok("GET", `/api/papers/${name}/download`, { headers: ada.headers })).toEqual({ can_download: false, uploaded_by_me: true, i_can_download: true, file_url: expect.stringMatching(/^\/uploads\/[0-9a-f]{64}\.pdf\?until=\d+&sig=[\w-]{43}$/) });
    expect(await ok("GET", `/api/papers/${name}/download`)).toEqual({ can_download: false, uploaded_by_me: false, i_can_download: false, file_url: null });
    // A link opens it for anyone, and offers nobody the file.
    expect((await ok("GET", `/api/viewer/${digest}/lean`)).paper).toMatchObject({ can_download: false, i_can_download: false });

    // The copy with Papol's OCR in it is a download too.
    expect((await call("GET", `/api/papers/${name}/ocr`, { headers: grace.headers })).status).toBe(403);
    expect((await call("GET", `/api/papers/${name}/ocr`)).status).toBe(403);
    expect((await call("GET", `/api/papers/${name}/ocr`, { headers: ada.headers })).status).toBe(200);

    // Anyone corrects a paper's details, and that is no way to the file.
    expect((await call("PUT", `/api/papers/${name}`, { headers: grace.headers, json: { can_download: true } })).status).toBe(403);
    expect((await call("PUT", `/api/papers/${name}`, { headers: grace.headers, json: { journal: "Nature", can_download: true } })).status).toBe(403);
    expect(await ok("PUT", `/api/papers/${name}`, { headers: grace.headers, json: { journal: "Nature" } })).toMatchObject({ journal: "Nature", can_download: false, i_can_download: false });
    expect((await call("PUT", `/api/papers/${name}`, { headers: ada.headers, json: { can_download: "no" } })).status).toBe(422);

    // A data export carries the uploader's file and leaves it out of anyone else's.
    expect(await exportedFiles(ada)).toEqual(["pdfs/shown-not-handed-on.pdf"]);
    expect(await exportedFiles(grace)).toEqual([]);

    // Asked once, it is never taken back: not by the uploader either.
    expect((await call("PUT", `/api/papers/${name}`, { headers: ada.headers, json: { can_download: true } })).status).toBe(409);
    expect((await call("PUT", `/api/papers/${name}`, { headers: ada.headers, json: { title: "Retitled", can_download: true } })).status).toBe(409);
    expect(await ok("PUT", `/api/papers/${name}`, { headers: ada.headers, json: { title: "Retitled", can_download: false } })).toMatchObject({ title: "Retitled", can_download: false });
    expect(await row("SELECT can_download FROM papers WHERE sha256 = ?", digest)).toEqual({ can_download: 0 });
    expect(await ok("GET", `/api/papers/${name}`, { headers: grace.headers })).toMatchObject({ can_download: false, i_can_download: false });
  });

  it("may be asked by the uploader after the upload, and by nobody else", async () => {
    const ada = await register(), grace = await register();
    const digest = await stored("%PDF-1.4 thought better of it later");
    const name = digest.slice(0, 32);
    await saved(ada, digest);
    await ok("POST", `/api/papers/${name}/add-to-nook`, { headers: grace.headers });
    expect(await exportedFiles(grace)).toEqual(["pdfs/shown-not-handed-on.pdf"]);
    expect((await call("PUT", `/api/papers/${name}`, { headers: grace.headers, json: { can_download: false } })).status).toBe(403);
    // Saying no to what was never asked changes nothing.
    expect(await ok("PUT", `/api/papers/${name}`, { headers: ada.headers, json: { can_download: true } })).toMatchObject({ can_download: true });
    expect(await ok("PUT", `/api/papers/${name}`, { headers: ada.headers, json: { can_download: false } })).toMatchObject({ can_download: false, i_can_download: true });
    expect(await ok("GET", `/api/papers/${name}`, { headers: grace.headers })).toMatchObject({ can_download: false, i_can_download: false });
    expect(await exportedFiles(grace)).toEqual([]);
    expect((await call("PUT", `/api/papers/${name}`, { headers: ada.headers, json: { can_download: true } })).status).toBe(409);
  });

  it("is an ordinary paper unless asked, and a later upload of the same bytes cannot withhold it", async () => {
    const ada = await register(), grace = await register();
    const digest = await stored("%PDF-1.4 a preprint anyone may have");
    expect(await saved(ada, digest)).toMatchObject({ can_download: true, uploaded_by_me: true, i_can_download: true });
    // Papol held these bytes already: whether they may be downloaded is their first uploader's.
    expect(await saved(grace, digest, { can_download: false })).toMatchObject({ can_download: true, uploaded_by_me: false, i_can_download: true });
    expect((await call("POST", "/api/papers", { headers: (await register()).headers, json: { title: "Malformed", file_path: `${digest}.pdf`, can_download: "yes" } })).status).toBe(422);
  });

  it("is asked for by a replica when it first sends the paper, and travels to every replica", async () => {
    const ada = await register(), grace = await register();
    const digest = await stored("%PDF-1.4 added on a Mac, offline");
    const paper = (values: Json = {}) => ({ table: "papers", uuid: digest, operation: "upsert", values: { title: "From the Mac", file_path: `${digest}.pdf`, sha256: digest, ...values } });
    const copy = () => ({ table: "copies", uuid: uuid(), operation: "upsert", values: { paper_sha256: digest } });

    const sent = await pushed(ada, mutation([paper({ can_download: false }), copy()]));
    expect(sent.rows[0]).toMatchObject({ table: "papers", sha256: digest, can_download: false });
    expect(sent.rows[0]).not.toHaveProperty("uploaded_by");
    expect(await row("SELECT can_download, uploaded_by FROM papers WHERE sha256 = ?", digest)).toEqual({ can_download: 0, uploaded_by: ada.uuid });

    // Another replica importing the same file is saying it has it too, and changes nothing.
    await pushed(grace, mutation([paper({ can_download: true }), copy()]));
    expect(await row("SELECT can_download, uploaded_by FROM papers WHERE sha256 = ?", digest)).toEqual({ can_download: 0, uploaded_by: ada.uuid });
    const snapshot = await ok("GET", "/api/sync/snapshot", { headers: grace.headers });
    expect(snapshot.rows.find((r: Json) => r.table === "papers")).toMatchObject({ sha256: digest, can_download: false });
    expect(await ok("GET", `/api/papers/${digest.slice(0, 32)}`, { headers: grace.headers })).toMatchObject({ i_can_download: false });
  });
});
