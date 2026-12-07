// node --test scripts/mac-build-for-schema.test.mjs
//
// The script against a stand-in for gh: a repository whose releases, tags
// and workflow runs are a JSON file, and which writes down what it was asked.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "mac-build-for-schema.sh");

// gh, as far as the script uses it. `--jq` is handed to the real jq.
const GH = `#!/usr/bin/env node
const { readFileSync, writeFileSync, appendFileSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const file = process.env.FAKE_GH + "/state.json";
const state = JSON.parse(readFileSync(file, "utf8"));
const args = process.argv.slice(2);
const jq = args.includes("--jq") ? args[args.indexOf("--jq") + 1] : null;
const path = args.find((a) => a.startsWith("repos/"));
const post = args.includes("POST");
appendFileSync(process.env.FAKE_GH + "/calls.log", (post ? "POST " : "GET ") + path + "\\n");
const fail = (message) => { console.log(message); process.exit(1); };
let body;
if (state.down > 0) { state.down -= 1; writeFileSync(file, JSON.stringify(state)); fail("HTTP 502"); }
if (path.includes("/contents/")) {
  const ref = path.split("ref=")[1];
  if (!(ref in state.schemas)) fail("gh: Not Found (HTTP 404)");
  body = { schema_version: state.schemas[ref] };
} else if (path.endsWith("/releases/latest")) {
  if (!state.latest) fail("gh: Not Found (HTTP 404)");
  body = { tag_name: state.latest };
} else if (post && path.endsWith("/dispatches")) {
  state.runs.unshift({ id: 7, status: "in_progress", conclusion: null, head_sha: "main",
    created_at: "9999-01-01T00:00:00Z", display_title: "Release Papol macOS (patch)" });
  body = {};
} else if (path.includes("/workflows/")) {
  body = { workflow_runs: state.runs };
} else if (path.includes("/actions/runs/")) {
  const run = state.runs.find((r) => String(r.id) === path.split("/").pop());
  // The run takes a few questions to finish, then ends as the test says.
  if (run.status !== "completed" && (state.rounds -= 1) <= 0) {
    run.status = "completed";
    run.conclusion = state.ends;
    if (state.publishes) { state.latest = state.publishes; state.schemas[state.publishes] = state.schemas[run.head_sha]; }
  }
  body = run;
}
writeFileSync(file, JSON.stringify(state));
if (!jq) { console.log(JSON.stringify(body)); process.exit(0); }
const out = spawnSync("jq", ["-r", jq], { input: JSON.stringify(body), encoding: "utf8" });
process.stdout.write(out.stdout);
process.exit(out.status);
`;

// A checkout on schema 9 and a repository in the given state; what the
// script printed, how it ended, and what it asked of GitHub.
function run(state) {
  const root = mkdtempSync(join(tmpdir(), "papol-mac-build-"));
  mkdirSync(join(root, "schema"));
  mkdirSync(join(root, "bin"));
  writeFileSync(join(root, "schema/sync_registry.json"), JSON.stringify({ schema_version: 9 }));
  writeFileSync(join(root, "bin/gh"), GH);
  chmodSync(join(root, "bin/gh"), 0o755);
  writeFileSync(join(root, "state.json"), JSON.stringify({ runs: [], rounds: 3, ends: "success", ...state }));
  writeFileSync(join(root, "calls.log"), "");
  const result = spawnSync("bash", [SCRIPT], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}`, FAKE_GH: root,
      GITHUB_REPOSITORY: "papol/papol", POLL_SECONDS: "0", WAIT_MINUTES: "1",
    },
  });
  const calls = readFileSync(join(root, "calls.log"), "utf8");
  return { status: result.status, out: result.stdout + result.stderr, dispatched: (calls.match(/^POST /gm) ?? []).length };
}

const OLD = { latest: "macos-v0.8.0", schemas: { "macos-v0.8.0": 8, main: 9 } };

test("a schema the latest release already speaks asks for nothing", () => {
  const { status, out, dispatched } = run({ latest: "macos-v0.8.1", schemas: { "macos-v0.8.1": 9, main: 9 } });
  assert.equal(status, 0, out);
  assert.equal(dispatched, 0);
});

test("a schema with no build gets a release, and the deploy waits for it", () => {
  const { status, out, dispatched } = run({ ...OLD, publishes: "macos-v0.8.1" });
  assert.equal(status, 0, out);
  assert.equal(dispatched, 1);
  assert.match(out, /macos-v0\.8\.1, is a build for schema 9/);
});

test("the first release of all is asked for too", () => {
  const { status, out, dispatched } = run({ latest: null, schemas: { main: 9 }, publishes: "macos-v0.1.0" });
  assert.equal(status, 0, out);
  assert.equal(dispatched, 1);
});

test("a release that fails stops the deploy", () => {
  const { status, out, dispatched } = run({ ...OLD, ends: "failure" });
  assert.equal(status, 1, out);
  assert.equal(dispatched, 1);
  assert.match(out, /the Mac release failed \(failure\)/);
});

test("a release already running for this schema is waited for, not repeated", () => {
  const { status, out, dispatched } = run({
    ...OLD,
    schemas: { ...OLD.schemas, abc: 9 },
    runs: [{ id: 5, status: "in_progress", conclusion: null, head_sha: "abc", created_at: "2026-12-07T00:00:00Z", display_title: "Release Papol macOS (patch)" }],
    publishes: "macos-v0.8.1",
  });
  assert.equal(status, 0, out);
  assert.equal(dispatched, 0);
});

test("a running release of the old schema, a dry run, and the gate are not it", () => {
  const { status, out, dispatched } = run({
    ...OLD,
    schemas: { ...OLD.schemas, old: 8, abc: 9 },
    runs: [
      { id: 4, status: "in_progress", conclusion: null, head_sha: "old", created_at: "2026-12-07T00:00:00Z", display_title: "Release Papol macOS (patch)" },
      { id: 3, status: "in_progress", conclusion: null, head_sha: "abc", created_at: "2026-12-07T00:00:00Z", display_title: "Dry run of a Papol macOS release (patch)" },
      { id: 2, status: "in_progress", conclusion: null, head_sha: "abc", created_at: "2026-12-07T00:00:00Z", display_title: "Papol macOS" },
    ],
    publishes: "macos-v0.8.1",
  });
  assert.equal(status, 0, out);
  assert.equal(dispatched, 1);
});

test("main on another schema is left to main's own deploy", () => {
  const { status, out, dispatched } = run({ ...OLD, schemas: { "macos-v0.8.0": 8, main: 10 } });
  assert.equal(status, 1, out);
  assert.equal(dispatched, 0);
  assert.match(out, /main is on schema 10/);
});

test("GitHub not answering is not a schema with no build", () => {
  const { status, out, dispatched } = run({ latest: "macos-v0.8.1", schemas: { "macos-v0.8.1": 9, main: 9 }, down: 2 });
  assert.equal(status, 0, out);
  assert.equal(dispatched, 0);
});
