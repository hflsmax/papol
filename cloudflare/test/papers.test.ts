// Papers through the API: the name a link carries, the upload and the
// job that reads it, saving, opening, editing, taking a copy and letting
// one go, and the PDF itself.
import { createExecutionContext, createMessageBatch, env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import worker from "../src/index";
import { enqueue } from "../src/jobs/queue";
import type { Wakeup } from "../src/jobs/run";
import { byDoi, summarizeCrossref, summarizeOpenalex } from "../src/papers/bibliography";
import { extractDoi, extractArxivId, paperVenue, titleFromFilename } from "../src/papers/extract";
import { VENUES } from "../src/papers/venues";
import { call, count, defaultShelf, exec, ok, paperWithCopy, register, row, rows, sha256, uuid, type Account } from "./helpers";

const A_PAPER = "a1b2c3d4" + "0".repeat(24) + "f".repeat(32);
// Agrees with A_PAPER for the whole of its short name and differs after it.
const ITS_TWIN = A_PAPER.slice(0, 32) + "e".repeat(32);
const NAME = A_PAPER.slice(0, 32);

async function woken(...uuids: string[]) {
  const batch = createMessageBatch<Wakeup>("papol-jobs", uuids.map((id) => ({ id: uuid(), timestamp: new Date(), body: { job: id }, attempts: 1 })));
  await worker.queue(batch, env, createExecutionContext());
}

async function aPaper(digest = A_PAPER, title = "A paper by its name") {
  const at = new Date().toISOString();
  await exec("INSERT INTO papers (sha256, title, file_path, created_at, updated_at, revision) VALUES (?, ?, ?, ?, ?, 1)", digest, title, `${digest}.pdf`, at, at);
}

// An upload as the browser makes one: the bytes into the bucket under
// their digest by the address it was given (files.test.ts), then the word
// that they are in.
async function upload(account: Account, name: string, bytes: string, block: TitleBlock | null = null) {
  const digest = await sha256(bytes);
  await env.FILES.put(`uploads/${digest}.pdf`, bytes, { httpMetadata: { contentType: "application/pdf" } });
  return call("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, uploaded_name: name, title_block: block } });
}

// The bibliographic APIs, stood in for by host.
function apis(answers: Record<string, (url: URL) => Response>) {
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const answer = answers[url.hostname];
    return answer ? answer(url) : new Response("no such host", { status: 502 });
  });
}
// What the browser reads off the title block and sends with the upload.
type TitleBlock = { title: string | null; authors: string[]; journal: string | null; year: number | null; doi: string | null; arxiv_id: string | null };
const titleBlock = (read: Partial<TitleBlock> = {}): TitleBlock => ({ title: null, authors: [], journal: null, year: null, doi: null, arxiv_id: null, ...read });
const crossrefWork = { message: { DOI: "10.1145/2984511.2984540", title: ["Metamaterial Mechanisms"], "container-title": ["Proceedings of UIST '16"],
  issued: { "date-parts": [[2016]] }, author: [{ given: "Alexandra", family: "Ion" }, { given: "Patrick", family: "Baudisch" }] } };

describe("the name a link carries", () => {
  it("opens a paper by the first half of its digest, whatever the case, and answers with the whole", async () => {
    const account = await register();
    await aPaper();
    for (const name of [NAME, NAME.toUpperCase()]) {
      const page = await ok("GET", `/api/papers/${name}`, { headers: account.headers });
      expect(page.sha256).toBe(A_PAPER);
      expect(page.title).toBe("A paper by its name");
    }
  });

  it("reads one shape of name and no other", async () => {
    const account = await register();
    await aPaper();
    for (const wrong of [A_PAPER, A_PAPER.slice(0, 31), A_PAPER.slice(0, 33), A_PAPER.slice(0, 48), "z".repeat(32), "-".repeat(32), "%".repeat(32), "_".repeat(32), `${A_PAPER.slice(0, 31)}!`, "c".repeat(32)]) {
      expect((await call("GET", `/api/papers/${wrong}`, { headers: account.headers })).status, wrong).toBe(404);
    }
  });

  it("refuses two papers sharing a name rather than guessing", async () => {
    const account = await register();
    await aPaper();
    await aPaper(ITS_TWIN, "A paper whose name collides");
    const response = await call("GET", `/api/papers/${NAME}`, { headers: account.headers });
    expect(response.status).toBe(409);
    expect((await response.json<any>()).detail).toContain("more than one");
  });

  it("still names a file by the whole digest", async () => {
    const account = await register();
    const response = await call("POST", "/api/files/upload-address", { headers: account.headers, json: { kind: "paper", sha256: NAME, size: 1, name: "short.pdf" } });
    expect(response.status).toBe(422);
    expect((await response.json<any>()).detail).toContain("sha256");
  });
});

describe("what a PDF says about itself", () => {
  it("finds the complete DOI, skipping a split one, and an arXiv id in either spelling", () => {
    expect(extractDoi("supporting info at 10.1073/pnas. and then doi: 10.1073/pnas.2423301122.")).toBe("10.1073/pnas.2423301122");
    expect(extractDoi("see https://doi.org/10.1145/2984511.2984540, cited")).toBe("10.1145/2984511.2984540");
    expect(extractDoi("nothing here")).toBeNull();
    expect(extractDoi("https://doi.org/10.1145/nnnnnnn.nnnnnnn")).toBeNull();
    expect(extractDoi("doi 10.1145/XXXXXXX.XXXXXXX then https://doi.org/10.1145/3408990")).toBe("10.1145/3408990");
    expect(extractDoi("a Springer suffix 10.1007/s00453-011-9554-x")).toBe("10.1007/s00453-011-9554-x");
    expect(extractArxivId("arXiv:1607.06450v2 [cs.LG]")).toBe("1607.06450v2");
    expect(extractArxivId("at arxiv.org/abs/hep-th/9901001")).toBe("hep-th/9901001");
    expect(titleFromFilename("2016UIST-Metamaterial_AuthorsCopy.pdf")).toBe("2016uist Metamaterial Authorscopy");
  });

  it("reads an upload, stored once under its digest, by a job the uploader polls", async () => {
    const account = await register();
    const pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF";
    const digest = await sha256(pdf);
    const printed = titleBlock({ title: "METAMATERIAL MECHANISMS", doi: "10.1145/2984511.2984540" });
    const first = await upload(account, "Some-Paper.pdf", pdf, printed);
    expect(first.status, await first.clone().text()).toBe(202);
    const ticket = await first.json<any>();
    expect(ticket).toMatchObject({ file_path: `${digest}.pdf`, sha256: digest });
    expect((await upload(account, "Some-Paper.pdf", pdf, printed)).status).toBe(202);
    expect((await env.FILES.list({ prefix: "uploads/" })).objects.map((o) => o.key)).toEqual([`uploads/${digest}.pdf`]);
    expect((await ok("GET", `/api/jobs/${ticket.job}`, { headers: account.headers })).status).toBe("queued");

    apis({ "api.crossref.org": () => Response.json(crossrefWork) });
    await woken(ticket.job);
    const done = await ok("GET", `/api/jobs/${ticket.job}`, { headers: account.headers });
    expect(done.status).toBe("done");
    expect(done.result).toEqual({ doi: "10.1145/2984511.2984540", title: "Metamaterial Mechanisms", authors: JSON.stringify(["Alexandra Ion", "Patrick Baudisch"]),
      journal: "Proceedings of UIST '16", year: 2016, file_path: `${digest}.pdf` });
  });

  it("takes the title block when no index answers, the filename when the browser read none, and fails with a sentence when the indexes do not answer", async () => {
    const account = await register();
    const ticket = await (await upload(account, "Some-Paper.pdf", "%PDF-1.4 unresolved")).json<any>();
    apis({});
    await woken(ticket.job);
    expect((await ok("GET", `/api/jobs/${ticket.job}`, { headers: account.headers })).result.title).toBe("Some Paper");

    // No identifier on the page: what the paper says of itself, as read.
    const untitled = await (await upload(account, "scan.pdf", "%PDF-1.4 no identifier",
      titleBlock({ title: "What the Paper Says", authors: ["A. Author"], journal: "A Venue", year: 2021 }))).json<any>();
    await woken(untitled.job);
    expect((await ok("GET", `/api/jobs/${untitled.job}`, { headers: account.headers })).result)
      .toMatchObject({ doi: null, title: "What the Paper Says", authors: JSON.stringify(["A. Author"]), journal: "A Venue", year: 2021 });

    const second = await (await upload(account, "other.pdf", "%PDF-1.4 unreachable", titleBlock({ doi: "10.1234/unreachable" }))).json<any>();
    apis({ "api.crossref.org": () => new Response("down", { status: 503 }), "api.openalex.org": () => new Response("down", { status: 500 }) });
    await woken(second.job);
    expect(await ok("GET", `/api/jobs/${second.job}`, { headers: account.headers })).toMatchObject({ status: "failed", detail: "Metadata lookup failed" });
  });

  // An author's copy of a published paper, as ceptre-tog.pdf is: typeset
  // in IEEE Transactions style, it prints its title, its authors and
  // nothing of where it appeared — no DOI, venue line, copyright or year.
  const ceptre = titleBlock({ title: "Modeling Game Mechanics with Ceptre", authors: ["Chris Martens", "Alexander Card", "Henry Crain", "Asha Khatri"] });
  const people = (...names: string[]) => names.map((name) => ({ given: name.split(" ")[0], family: name.split(" ").slice(1).join(" ") }));
  const ceptreArticle = { DOI: "10.1109/TG.2099.0000001", type: "journal-article", title: ["Modeling Game Mechanics With Ceptre"], "container-title": ["IEEE Transactions on Games"],
    issued: { "date-parts": [[2024]] }, author: people("Chris Martens", "Alexander Card", "Henry Crain", "Asha Khatri") };

  it("finds the published version of a paper that prints no identifier, by its title and its authors", async () => {
    const account = await register();
    const asked: string[] = [];
    apis({
      "api.crossref.org": (url) => {
        asked.push(url.searchParams.get("query.bibliographic") ?? url.pathname);
        return Response.json({ message: { items: [
          // A preprint server's copy is not the published version.
          { ...ceptreArticle, DOI: "10.36227/techrxiv.0000001", type: "posted-content", "container-title": [] },
          // The same people's earlier paper, whose title is not this one.
          { DOI: "10.1007/978-3-319-00000-0_1", type: "proceedings-article", title: ["Ceptre: A Language for Modeling Generative Interactive Systems"],
            "container-title": ["AIIDE"], issued: { "date-parts": [[2015]] }, author: people("Chris Martens") },
          ceptreArticle,
        ] } });
      },
      "api.openalex.org": () => { asked.push("openalex"); return Response.json({ results: [] }); },
    });
    const ticket = await (await upload(account, "ceptre-tog.pdf", "%PDF-1.4 an author's copy", ceptre)).json<any>();
    await woken(ticket.job);
    expect((await ok("GET", `/api/jobs/${ticket.job}`, { headers: account.headers })).result).toMatchObject({
      doi: "10.1109/TG.2099.0000001", title: "Modeling Game Mechanics With Ceptre",
      authors: JSON.stringify(["Chris Martens", "Alexander Card", "Henry Crain", "Asha Khatri"]), journal: "IEEE Transactions on Games", year: 2024,
      // What the PDF printed, for the form to offer back.
      as_printed: { doi: null, title: "Modeling Game Mechanics with Ceptre", authors: JSON.stringify(["Chris Martens", "Alexander Card", "Henry Crain", "Asha Khatri"]), journal: null, year: null },
    });
    // One free search, by the names and the title; the metered one is not spent.
    expect(asked).toEqual(["Chris Martens, Alexander Card, Henry Crain, Asha Khatri. Modeling Game Mechanics with Ceptre"]);

    // Papol holding the published paper already, the author's copy is offered as a version of it.
    await exec("INSERT INTO papers (sha256, doi, title, file_path, created_at, updated_at, revision) VALUES (?, ?, ?, ?, ?, ?, 1)",
      "9".repeat(64), "10.1109/TG.2099.0000001", "Modeling Game Mechanics With Ceptre", `${"9".repeat(64)}.pdf`, new Date().toISOString(), new Date().toISOString());
    const again = await (await upload(account, "ceptre-tog.pdf", "%PDF-1.4 another author's copy", ceptre)).json<any>();
    await woken(again.job);
    expect((await ok("GET", `/api/jobs/${again.job}`, { headers: account.headers })).result.existing).toMatchObject({ sha256: "9".repeat(64) });
  });

  // Crossref's live answer to this search, asked 2026-11-22 (all five
  // items, in its order, with the fields the search selects).
  const crossrefLive = { message: { items: [
    { DOI: "10.1109/tg.2023.3292982", type: "journal-article", title: ["Modeling Game Mechanics With Ceptre"], "container-title": ["IEEE Transactions on Games"], issue: "2",
      issued: { "date-parts": [[2024, 6]] }, author: people("Chris Martens", "Alexander Card", "Henry Crain", "Asha Khatri"), score: 71.68 },
    { DOI: "10.1109/vlhcc.2019.8818687", type: "proceedings-article", title: ["The Ceptre Editor: A Structure Editor for Rule-Based System Simulation"],
      "container-title": ["2019 IEEE Symposium on Visual Languages and Human-Centric Computing (VL/HCC)"], issued: { "date-parts": [[2019, 10]] }, author: people("Alexander Card", "Chris Martens"), score: 33.09 },
    { DOI: "10.1609/aiide.v11i1.12784", type: "journal-article", title: ["Ceptre: A Language for Modeling Generative Interactive Systems"],
      "container-title": ["Proceedings of the AAAI Conference on Artificial Intelligence and Interactive Digital Entertainment"], issue: "1", issued: { "date-parts": [[2015, 11, 19]] }, author: people("Chris Martens"), score: 28.65 },
    { DOI: "10.32920/21908451.v1", type: "posted-content", title: ["Game Design II - Game Mechanics (Course Intro)"], issued: { "date-parts": [[2023, 1, 17]] }, author: people("Kristopher Alexander"), score: 28.19 },
    { DOI: "10.32920/21908451", type: "posted-content", title: ["Game Design II - Game Mechanics (Course Intro)"], issued: { "date-parts": [[2023, 1, 17]] }, author: people("Kristopher Alexander"), score: 28.16 },
  ] } };

  it("takes the IEEE Transactions on Games article from Crossref's live answer for ceptre-tog.pdf", async () => {
    const account = await register();
    apis({ "api.crossref.org": () => Response.json(crossrefLive), "api.openalex.org": () => { throw new Error("OpenAlex should not be asked"); } });
    const ticket = await (await upload(account, "ceptre-tog.pdf", "%PDF-1.4 ceptre, live", ceptre)).json<any>();
    await woken(ticket.job);
    expect((await ok("GET", `/api/jobs/${ticket.job}`, { headers: account.headers })).result).toMatchObject({
      doi: "10.1109/tg.2023.3292982", title: "Modeling Game Mechanics With Ceptre", journal: "IEEE Transactions on Games", year: 2024,
      authors: JSON.stringify(["Chris Martens", "Alexander Card", "Henry Crain", "Asha Khatri"]),
    });
  });

  it("takes no search result for the published version unless the title and the names agree, and keeps the title block then", async () => {
    const account = await register();
    const asked: string[] = [];
    const answer = (items: unknown[], openalex: unknown[] = []) => apis({
      "api.crossref.org": () => { asked.push("crossref"); return Response.json({ message: { items } }); },
      "api.openalex.org": () => { asked.push("openalex"); return Response.json({ results: openalex }); },
    });
    const read = async (block: TitleBlock) => {
      const ticket = await (await upload(account, "copy.pdf", `%PDF-1.4 ${Math.random()}`, block)).json<any>();
      await woken(ticket.job);
      return (await ok("GET", `/api/jobs/${ticket.job}`, { headers: account.headers })).result;
    };
    // The same title by other people is another paper.
    answer([{ ...ceptreArticle, author: people("Ada Lovelace", "Alan Turing") }]);
    expect(await read(ceptre)).toMatchObject({ doi: null, title: "Modeling Game Mechanics with Ceptre", journal: null, year: null });
    // A longer title that contains this one is another paper too.
    answer([{ ...ceptreArticle, title: ["Modeling Game Mechanics with Ceptre and Linear Logic Programming for Interactive Narrative"] }]);
    expect((await read(ceptre)).doi).toBeNull();
    // Crossref convinced of nothing, OpenAlex is asked, and its find taken
    // with the venue the publisher registered.
    asked.length = 0;
    apis({
      "api.crossref.org": (url) => { asked.push("crossref"); return url.pathname.startsWith("/works/") ? Response.json({ message: ceptreArticle }) : Response.json({ message: { items: [] } }); },
      "api.openalex.org": () => { asked.push("openalex"); return Response.json({ results: [{ display_name: "Modeling Game Mechanics with Ceptre", publication_year: 2024,
        doi: "https://doi.org/10.1109/tg.2099.0000001", authorships: [{ author: { display_name: "Chris Martens" } }, { author: { display_name: "Alexander Card" } }],
        primary_location: { source: { display_name: "IEEE Transactions on Games", type: "journal" } } }] }); },
    });
    expect(await read(ceptre)).toMatchObject({ doi: "10.1109/TG.2099.0000001", journal: "IEEE Transactions on Games", year: 2024 });
    expect(asked).toEqual(["crossref", "openalex", "crossref"]);
    // No names read, nothing to tell one paper of that title from another: not asked.
    asked.length = 0;
    expect(await read(titleBlock({ title: "Modeling Game Mechanics with Ceptre" }))).toMatchObject({ doi: null });
    expect(asked).toEqual([]);
    // Neither index answering is no answer, and no failure: the title block as read.
    apis({ "api.crossref.org": () => new Response("down", { status: 503 }), "api.openalex.org": () => new Response("down", { status: 500 }) });
    expect(await read(titleBlock({ ...ceptre, journal: "A Venue", year: 2023 }))).toMatchObject({ doi: null, title: "Modeling Game Mechanics with Ceptre", journal: "A Venue", year: 2023 });
  });

  it("asks the registry that holds a DOI, and OpenAlex only when CrossRef itself cannot answer", async () => {
    // Who was asked, in order, for one lookup.
    const route = (answers: Record<string, () => Response>) => {
      const asked: string[] = [];
      apis(Object.fromEntries(Object.entries(answers).map(([host, answer]) => [host, () => { asked.push(host.split(".")[1]); return answer(); }])));
      return asked;
    };
    const datacite = (title: string) => () => Response.json({ data: { attributes: { doi: "10.1/x", titles: [{ title }], creators: [{ givenName: "Ada", familyName: "Lovelace" }], publicationYear: 2020, publisher: "Zenodo" } } });
    const missing = () => new Response("", { status: 404 });
    const down = () => new Response("", { status: 503 });

    // CrossRef knows it: nobody else is asked.
    let asked = route({ "api.crossref.org": () => Response.json({ message: { title: ["Publisher title"] } }), "api.openalex.org": missing, "api.datacite.org": missing });
    expect((await byDoi(env, "10.1/x"))?.title).toBe("Publisher title");
    expect(asked).toEqual(["crossref"]);

    // CrossRef has never heard of it: DataCite, never OpenAlex.
    asked = route({ "api.crossref.org": missing, "api.openalex.org": () => Response.json({ display_name: "Indexed title" }), "api.datacite.org": datacite("Registered title") });
    expect(await byDoi(env, "10.1/x")).toMatchObject({ title: "Registered title", authors: ["Ada Lovelace"], year: 2020, venue: null, host: "Zenodo", source: "datacite" });
    expect(asked).toEqual(["crossref", "datacite"]);
    asked = route({ "api.crossref.org": missing, "api.openalex.org": () => Response.json({ display_name: "Indexed title" }), "api.datacite.org": missing });
    expect(await byDoi(env, "10.1/x")).toBeNull();
    expect(asked).toEqual(["crossref", "datacite"]);
    // ... and DataCite down then is nobody knowing it, not an outage.
    route({ "api.crossref.org": missing, "api.datacite.org": down });
    expect(await byDoi(env, "10.1/x")).toBeNull();

    // CrossRef down: OpenAlex stands in, and DataCite after it.
    asked = route({ "api.crossref.org": down, "api.openalex.org": () => Response.json({ display_name: "Indexed title" }), "api.datacite.org": missing });
    expect((await byDoi(env, "10.1/x"))?.title).toBe("Indexed title");
    expect(asked).toEqual(["crossref", "openalex"]);
    asked = route({ "api.crossref.org": down, "api.openalex.org": missing, "api.datacite.org": datacite("Registered title") });
    expect((await byDoi(env, "10.1/x"))?.title).toBe("Registered title");
    expect(asked).toEqual(["crossref", "openalex", "datacite"]);
    route({ "api.crossref.org": down, "api.openalex.org": () => new Response("", { status: 429 }), "api.datacite.org": down });
    await expect(byDoi(env, "10.1/x")).rejects.toThrow("CrossRef, OpenAlex and DataCite are unavailable");

    // An arXiv DOI is DataCite's alone: found, unknown, or down, neither
    // CrossRef nor OpenAlex is asked.
    for (const [answer, found] of [[datacite("Attention Is All You Need"), "Attention Is All You Need"], [missing, null], [down, null]] as const) {
      asked = route({ "api.crossref.org": () => Response.json({ message: { title: ["CrossRef"] } }), "api.openalex.org": () => Response.json({ display_name: "A wrong title" }), "api.datacite.org": answer });
      expect((await byDoi(env, "10.48550/arXiv.1706.03762"))?.title ?? null).toBe(found);
      expect(asked).toEqual(["datacite"]);
    }
  });

  it("summarizes each API the way the viewer's card wants", () => {
    const crossref = summarizeCrossref({ ...crossrefWork.message, subtitle: ["A Subtitle"], abstract: "<jats:p>Some  text</jats:p>", "is-referenced-by-count": 12,
      link: [{ URL: "https://x/paper.pdf", "content-type": "application/pdf" }] });
    expect(crossref).toMatchObject({ title: "Metamaterial Mechanisms: A Subtitle", venue: "Proceedings of UIST '16", year: 2016, abstract: "Some text", citations: 12,
      url: "https://doi.org/10.1145/2984511.2984540", pdf_url: "https://x/paper.pdf", source: "crossref" });
    const openalex = summarizeOpenalex({ display_name: "Layer Normalization", publication_year: 2016, doi: "https://doi.org/10.48550/arXiv.1607.06450",
      authorships: [{ author: { display_name: "Jimmy Lei Ba" } }], cited_by_count: 9000,
      primary_location: { source: { display_name: "arXiv (Cornell University)", type: "repository" }, landing_page_url: "https://arxiv.org/abs/1607.06450" },
      abstract_inverted_index: { Training: [0], deep: [1], nets: [2] } });
    expect(openalex).toMatchObject({ title: "Layer Normalization", venue: null, host: "arXiv (Cornell University)", abstract: "Training deep nets", doi: "10.48550/arXiv.1607.06450", source: "openalex" });
  });

  it("names a conference paper's venue by the conference's short name, without its year", () => {
    const chi = "Proceedings of the 2017 CHI Conference on Human Factors in Computing Systems";
    const crossref = (event: unknown) => summarizeCrossref({ DOI: "10.1145/3025453.3025912", "container-title": [chi], event }).venue;
    expect(crossref({ name: "CHI '17: CHI Conference on Human Factors in Computing Systems", acronym: "CHI '17" })).toBe("CHI '17");
    expect(crossref({ name: "CHI '17: CHI Conference on Human Factors in Computing Systems" })).toBe("CHI '17");
    expect(crossref(undefined)).toBe(chi);
    expect(paperVenue("CHI '17")).toBe("CHI");
    expect(paperVenue("UIST ’16")).toBe("UIST");
    expect(paperVenue("ASPLOS 2024")).toBe("ASPLOS");
    expect(paperVenue(chi)).toBe(chi);
    expect(paperVenue("Nature")).toBe("Nature");
  });

  it("names the venue by an issue the publisher named, not one it numbered", () => {
    const pacmpl = "Proceedings of the ACM on Programming Languages";
    const crossref = (issue: string | undefined) => summarizeCrossref({ DOI: "10.1145/3158093", title: ["Linear Haskell"], "container-title": [pacmpl], volume: "2", issue }).venue;
    expect(crossref("POPL")).toBe(`${pacmpl} (POPL)`);
    expect(crossref("12")).toBe(pacmpl);
    expect(crossref("3-4")).toBe(pacmpl);
    expect(crossref(undefined)).toBe(pacmpl);
    expect(summarizeCrossref({ "container-title": ["Brain"], issue: "Supplement_1" }).venue).toBe("Brain (Supplement 1)");
    expect(summarizeCrossref({ issue: "POPL" }).venue).toBeNull();
    const openalex = summarizeOpenalex({ display_name: "Linear Haskell", biblio: { volume: "2", issue: "POPL" },
      primary_location: { source: { display_name: pacmpl, type: "journal" } } });
    expect(openalex.venue).toBe(`${pacmpl} (POPL)`);
  });

  it("takes OpenAlex's raw source name as the venue when no location has a source", () => {
    const popl = "Proceedings of the 39th annual ACM SIGPLAN-SIGACT symposium on Principles of programming languages";
    const bare = summarizeOpenalex({ display_name: "Information effects", publication_year: 2012,
      primary_location: { source: null, raw_source_name: popl }, locations: [{ source: null, raw_source_name: popl }], best_oa_location: null });
    expect(bare).toMatchObject({ venue: popl, host: null });
    const both = summarizeOpenalex({ display_name: "The Meaning of Memory Safety", publication_year: 2018,
      primary_location: { source: { display_name: "HAL", type: "repository" }, raw_source_name: "7th International Conference on Principles of Security and Trust (POST), Apr 2018" },
      locations: [{ source: null, raw_source_name: "Principles of Security and Trust" }, { source: { display_name: "Lecture Notes in Computer Science", type: "book series" }, raw_source_name: "LNCS" }] });
    expect(both).toMatchObject({ venue: "Lecture Notes in Computer Science", host: "HAL" });
  });

  it("re-reads a paper for the edit form, preferring what the file prints over a stale DOI", async () => {
    const account = await register();
    const digest = "4".repeat(64);
    await paperWithCopy(account, digest, "Incorrect imported title", { filePath: "countersnapping.pdf" });
    await exec("UPDATE papers SET doi = '10.0000/stale-doi' WHERE sha256 = ?", digest);
    await env.FILES.put("uploads/countersnapping.pdf", "%PDF-1.4\n%%EOF");
    const asked: string[] = [];
    apis({ "api.crossref.org": (url) => { asked.push(url.pathname); return Response.json({ message: { DOI: "10.1073/pnas.2423301122", title: ["Exotic mechanical properties"],
      author: [{ given: "Paul", family: "Ducarme" }], "container-title": ["PNAS"], issued: { "date-parts": [[2025]] } } }); } });
    const found = await ok("POST", `/api/papers/${digest.slice(0, 32)}/extract-metadata`, { headers: account.headers, json: { title_block: titleBlock({ doi: "10.1073/pnas.2423301122" }) } });
    expect(asked).toEqual([`/works/${encodeURIComponent("10.1073/pnas.2423301122")}`]);
    expect(found).toEqual({ doi: "10.1073/pnas.2423301122", title: "Exotic mechanical properties", authors: JSON.stringify(["Paul Ducarme"]), journal: "PNAS", year: 2025 });
    // With nothing read off the file, the paper's own DOI is asked about.
    asked.length = 0;
    await ok("POST", `/api/papers/${digest.slice(0, 32)}/extract-metadata`, { headers: account.headers });
    expect(asked).toEqual([`/works/${encodeURIComponent("10.0000/stale-doi")}`]);

    // A PDF is still the source when its DOI is absent from the indexes.
    // Re-reading it must not turn a successfully parsed title block into a
    // misleading "Metadata was not found" response.
    apis({
      "api.crossref.org": () => new Response("", { status: 404 }),
      "api.datacite.org": () => new Response("", { status: 404 }),
    });
    const printed = titleBlock({ title: "What the PDF Says", authors: ["Ada Author"], journal: "PDF Conf", year: 2024 });
    const fallback = await ok("POST", `/api/papers/${digest.slice(0, 32)}/extract-metadata`, { headers: account.headers, json: { title_block: printed } });
    expect(fallback).toEqual({ doi: null, title: "What the PDF Says", authors: JSON.stringify(["Ada Author"]), journal: "PDF Conf", year: 2024 });

    // A paper with no DOI whose file prints none: its published version, by its title and names.
    await exec("UPDATE papers SET doi = NULL WHERE sha256 = ?", digest);
    apis({ "api.crossref.org": () => Response.json({ message: { items: [{ DOI: "10.1109/TG.2099.0000001", type: "journal-article", title: ["Modeling Game Mechanics With Ceptre"],
      "container-title": ["IEEE Transactions on Games"], issued: { "date-parts": [[2024]] }, author: [{ given: "Chris", family: "Martens" }, { given: "Asha", family: "Khatri" }] }] } }) });
    const published = await ok("POST", `/api/papers/${digest.slice(0, 32)}/extract-metadata`, { headers: account.headers,
      json: { title_block: titleBlock({ title: "Modeling Game Mechanics with Ceptre", authors: ["Chris Martens", "Asha Khatri"] }) } });
    expect(published).toEqual({ doi: "10.1109/TG.2099.0000001", title: "Modeling Game Mechanics With Ceptre", authors: JSON.stringify(["Chris Martens", "Asha Khatri"]),
      journal: "IEEE Transactions on Games", year: 2024,
      as_printed: { doi: null, title: "Modeling Game Mechanics with Ceptre", authors: JSON.stringify(["Chris Martens", "Asha Khatri"]), journal: null, year: null } });
  });
});

describe("every paper's venue, asked again", () => {
  it("rewrites a venue from the paper's DOI, or from its title when it has an arXiv DOI or none", async () => {
    const pacmpl = "Proceedings of the ACM on Programming Languages";
    const at = new Date().toISOString();
    const paper = (digest: string, title: string, doi: string | null, journal: string | null) =>
      exec("INSERT INTO papers (sha256, doi, title, authors, journal, year, file_path, created_at, updated_at, revision) VALUES (?, ?, ?, ?, ?, 2024, ?, ?, ?, 1)",
        digest, doi, title, JSON.stringify(["Yuting Wang", "Zhong Shao"]), journal, `${digest}.pdf`, at, at);
    const [byDoi, preprint, unknown, conference] = ["a", "b", "c", "d"].map((c) => c.repeat(64));
    await paper(byDoi, "Linear Haskell", "10.1145/3158093", pacmpl);
    await paper(preprint, "An Abstract Stack Based Approach to Verified Compositional Compilation to Machine Code", "10.48550/arXiv.2311.12345", null);
    await paper(unknown, "Nobody Has Heard Of This", null, "The Page");
    const chi = "Proceedings of the 2017 CHI Conference on Human Factors in Computing Systems";
    await paper(conference, "Digital Mechanical Metamaterials", null, chi);
    const works: Record<string, Record<string, unknown>> = {
      "10.1145/3158093": { DOI: "10.1145/3158093", title: ["Linear Haskell"], "container-title": [pacmpl], issue: "POPL", issued: { "date-parts": [[2018]] } },
      "10.1145/3632925": { DOI: "10.1145/3632925", title: ["An Abstract Stack Based Approach to Verified Compositional Compilation to Machine Code"],
        "container-title": [pacmpl], issue: "POPL", issued: { "date-parts": [[2024]] }, author: [{ given: "Yuting", family: "Wang" }] },
      "10.1145/3025453.3025624": { DOI: "10.1145/3025453.3025624", title: ["Digital Mechanical Metamaterials"], "container-title": [chi],
        event: { name: "CHI '17: CHI Conference on Human Factors in Computing Systems", acronym: "CHI '17" }, issued: { "date-parts": [[2024]] }, author: [{ given: "Yuting", family: "Wang" }] },
    };
    apis({
      "api.crossref.org": (url) => {
        if (url.pathname.startsWith("/works/")) return Response.json({ message: works[decodeURIComponent(url.pathname.slice(7))] });
        const query = url.searchParams.get("query.bibliographic") ?? "";
        return Response.json({ message: { items: Object.values(works).filter((w) => query.includes((w.title as string[])[0])) } });
      },
      // OpenAlex knows the CHI paper by its long proceedings title.
      "api.openalex.org": (url) => url.pathname.includes("3025453.3025624")
        ? Response.json({ display_name: "Digital Mechanical Metamaterials", publication_year: 2024, doi: "https://doi.org/10.1145/3025453.3025624",
          primary_location: { source: { display_name: chi, type: "conference" } } })
        : Response.json({ results: [] }),
    });
    const job = enqueue(env.DB, VENUES);
    await job.statement.run();
    await woken(job.uuid);
    expect(await rows("SELECT sha256, journal, revision FROM papers ORDER BY sha256")).toEqual([
      { sha256: byDoi, journal: "POPL", revision: 2 },
      { sha256: preprint, journal: "POPL", revision: 2 },
      { sha256: unknown, journal: "The Page", revision: 1 },
      { sha256: conference, journal: "CHI", revision: 2 },
    ]);
    expect(await row("SELECT status FROM jobs WHERE uuid = ?", job.uuid)).toEqual({ status: "done" });
  });
});

describe("an upload that went straight to the bucket", () => {
  const pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF";

  it("queues the reading once the bytes are in, and not before", async () => {
    const account = await register();
    const digest = await sha256(pdf);
    const early = await call("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, uploaded_name: "Some-Paper.pdf" } });
    expect(early.status).toBe(404);
    await env.FILES.put(`uploads/${digest}.pdf`, pdf);
    const queued = await call("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, uploaded_name: "Some-Paper.pdf", identifier: { doi: "10.1145/2984511.2984540" } } });
    expect(queued.status, await queued.clone().text()).toBe(202);
    const ticket = await queued.json<any>();
    expect(ticket).toMatchObject({ file_path: `${digest}.pdf`, sha256: digest });
    expect(JSON.parse((await row<{ payload: string }>("SELECT payload FROM jobs WHERE uuid = ?", ticket.job))!.payload))
      .toEqual({ file_path: `${digest}.pdf`, uploaded_name: "Some-Paper.pdf", identifier: { doi: "10.1145/2984511.2984540" } });

    expect((await call("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: "../secret.pdf" } })).status).toBe(422);
    expect((await call("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, uploaded_name: "notes.txt" } })).status).toBe(400);
    // A malformed identifier is a bad hint, not a bad upload: dropped, and the PDF is read without it.
    for (const identifier of [{ doi: "not a doi" }, { doi: `10.1234/${"x".repeat(400)}` }, { arxiv_id: 42 }, "10.1145/2984511.2984540"]) {
      const kept = await ok("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, uploaded_name: "Some-Paper.pdf", identifier } });
      expect(JSON.parse((await row<{ payload: string }>("SELECT payload FROM jobs WHERE uuid = ?", kept.job))!.payload), JSON.stringify(identifier))
        .toEqual({ file_path: `${digest}.pdf`, uploaded_name: "Some-Paper.pdf" });
    }
    expect((await call("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, identifier: { arxiv_id: "1706.03762v5" } } })).status).toBe(202);
    // The title block goes with the job, held to the paper's limits; one
    // with nothing usable in it is none.
    const block = { title: "  As Printed ", authors: ["A. Author", 7, "x".repeat(300)], journal: "j".repeat(5000), year: 99, doi: "not a doi", arxiv_id: null };
    const read = await ok("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, uploaded_name: "Some-Paper.pdf", title_block: block } });
    expect(JSON.parse((await row<{ payload: string }>("SELECT payload FROM jobs WHERE uuid = ?", read.job))!.payload).title_block)
      .toEqual({ title: "As Printed", authors: ["A. Author"], journal: null, year: null, doi: null, arxiv_id: null });
    const empty = await ok("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, uploaded_name: "Some-Paper.pdf", title_block: { title: 3, authors: "A" } } });
    expect(JSON.parse((await row<{ payload: string }>("SELECT payload FROM jobs WHERE uuid = ?", empty.job))!.payload).title_block).toBeUndefined();
  });

  it("asks the indexes about a given identifier and never fetches the PDF, and turns to the title block only when they do not know it", async () => {
    const account = await register();
    const digest = await sha256(pdf);
    await env.FILES.put(`uploads/${digest}.pdf`, pdf);
    const printed = titleBlock({ title: "As Printed", authors: ["P. Rinted"], journal: "The Page", year: 2020 });
    const queue = (identifier: unknown, block: TitleBlock = printed) => ok("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, uploaded_name: "Some-Paper.pdf", identifier, title_block: block } });
    const asked: string[] = [];
    const answers = (known: boolean) => apis({
      "api.crossref.org": (url) => { asked.push(url.pathname); return known ? Response.json(crossrefWork) : new Response("", { status: 404 }); },
      "api.openalex.org": () => { asked.push("openalex"); return new Response("", { status: 404 }); },
      "api.datacite.org": () => { asked.push("datacite"); return new Response("", { status: 404 }); },
    });

    answers(true);
    const known = await queue({ doi: "10.1145/2984511.2984540" });
    await woken(known.job);
    expect((await ok("GET", `/api/jobs/${known.job}`, { headers: account.headers })).result).toMatchObject({ doi: "10.1145/2984511.2984540", title: "Metamaterial Mechanisms", year: 2016 });
    expect(asked).toEqual([`/works/${encodeURIComponent("10.1145/2984511.2984540")}`]);

    // An arXiv id is asked about through its DataCite DOI, of DataCite,
    // which registers it: CrossRef is not asked about it, only searched
    // for a published version, here finding none. arXiv knows no venue;
    // the title block's stands.
    asked.length = 0;
    apis({
      "api.datacite.org": (url) => { asked.push(url.pathname); return Response.json({ data: { attributes: {
        doi: "10.48550/arxiv.1706.03762", titles: [{ title: "Attention Is All You Need" }], publicationYear: 2017, publisher: "arXiv",
        creators: [{ name: "Vaswani, Ashish", givenName: "Ashish", familyName: "Vaswani" }, { name: "Shazeer, Noam", givenName: "Noam", familyName: "Shazeer" }],
      } } }); },
      "api.crossref.org": (url) => { asked.push(url.pathname); return new Response("", { status: 404 }); },
    });
    const arxiv = await queue({ arxiv_id: "1706.03762v5" });
    await woken(arxiv.job);
    expect((await ok("GET", `/api/jobs/${arxiv.job}`, { headers: account.headers })).result).toMatchObject({
      doi: "10.48550/arxiv.1706.03762", title: "Attention Is All You Need", authors: JSON.stringify(["Ashish Vaswani", "Noam Shazeer"]), journal: "The Page", year: 2017,
    });
    expect(asked).toEqual([`/dois/${encodeURIComponent("10.48550/arxiv.1706.03762")}`, "/works"]);
    // arXiv knows no venue; a preprint typeset by its journal prints one,
    // and a PACMPL issue is the conference.
    const typeset = await queue({ arxiv_id: "1706.03762v5" }, titleBlock({ journal: "Proceedings of the ACM on Programming Languages (ICFP)" }));
    await woken(typeset.job);
    expect((await ok("GET", `/api/jobs/${typeset.job}`, { headers: account.headers })).result).toMatchObject({ title: "Attention Is All You Need", journal: "ICFP" });
    // DataCite down: the title block as read; OpenAlex is not asked about
    // the arXiv DOI, only searched, after CrossRef, for a published version
    // by the title block's title and names — none convincing here.
    asked.length = 0;
    apis({
      "api.datacite.org": () => { asked.push("datacite"); return new Response("", { status: 503 }); },
      "api.crossref.org": () => { asked.push("crossref"); return Response.json(crossrefWork); },
      "api.openalex.org": () => { asked.push("openalex"); return Response.json({ display_name: "A wrong title" }); },
    });
    const fallback = await queue({ arxiv_id: "1706.03762v5" }, titleBlock({ title: "Attention Is All You Need", authors: ["Ashish Vaswani"], year: 2017 }));
    await woken(fallback.job);
    expect((await ok("GET", `/api/jobs/${fallback.job}`, { headers: account.headers })).result)
      .toMatchObject({ doi: "10.48550/arXiv.1706.03762", title: "Attention Is All You Need", authors: JSON.stringify(["Ashish Vaswani"]), year: 2017 });
    expect(asked).toEqual(["datacite", "crossref", "openalex"]);

    // Unknown to the indexes: the title block as read, and the given
    // identifier stays on the form.
    asked.length = 0;
    answers(false);
    const unknown = await queue({ doi: "10.9999/nobody-knows" });
    await woken(unknown.job);
    expect((await ok("GET", `/api/jobs/${unknown.job}`, { headers: account.headers })).result)
      .toMatchObject({ doi: "10.9999/nobody-knows", title: "As Printed", authors: JSON.stringify(["P. Rinted"]), journal: "The Page", year: 2020 });
    // CrossRef has never heard of it: DataCite is asked, not OpenAlex.
    expect(asked).toEqual([`/works/${encodeURIComponent("10.9999/nobody-knows")}`, "datacite"]);
  });

  // "Finite-Choice Logic Programming" as arXiv:2405.19040v3 prints it: the
  // arXiv stamp, the title and the names, and nothing of POPL. DataCite's
  // record and Crossref's search, as they answered on 2026-11-24.
  const people = (...names: string[]) => names.map((name) => ({ given: name.split(" ").slice(0, -1).join(" "), family: name.split(" ").pop() }));
  const finiteChoiceNames = ["Chris Martens", "Robert J. Simmons", "Michael Arntzenius"];
  const finiteChoicePreprint = (related: unknown[]) => ({ data: { attributes: {
    doi: "10.48550/arxiv.2405.19040", titles: [{ title: "Finite-Choice Logic Programming" }], publicationYear: 2024, publisher: "arXiv",
    creators: finiteChoiceNames.map((name) => ({ givenName: name.split(" ").slice(0, -1).join(" "), familyName: name.split(" ").pop() })),
    relatedIdentifiers: related,
  } } });
  const finiteChoicePopl = { DOI: "10.1145/3704849", type: "journal-article", title: ["Finite-Choice Logic Programming"],
    "container-title": ["Proceedings of the ACM on Programming Languages"], issue: "POPL", issued: { "date-parts": [[2025, 1, 7]] }, author: people(...finiteChoiceNames) };
  const finiteChoiceSearch = { message: { items: [
    finiteChoicePopl,
    { DOI: "10.1016/0743-1066(95)00149-2", type: "journal-article", title: ["Automatic finite unfolding using well-founded measures"],
      "container-title": ["The Journal of Logic Programming"], issue: "2", issued: { "date-parts": [[1996, 8]] }, author: people("Bern Martens", "Danny De Schreye") },
    { DOI: "10.1007/978-981-92-0184-6_1", type: "book-chapter", title: ["Finite Functional Programming"],
      "container-title": ["Lecture Notes in Computer Science", "Functional and Logic Programming"], issued: { "date-parts": [[2026]] }, author: people("Michael Arntzenius", "Max Willsey") },
  ] } };
  const finiteChoiceBlock = titleBlock({ title: "Finite-Choice Logic Programming", authors: finiteChoiceNames, arxiv_id: "2405.19040v3" });
  const asPreprint = { doi: "10.48550/arxiv.2405.19040", title: "Finite-Choice Logic Programming", authors: JSON.stringify(finiteChoiceNames), journal: null, year: 2024 };

  it("finds the published version of an arXiv preprint, by the registry's link to it or by its title and names", async () => {
    const account = await register();
    const digest = await sha256(pdf);
    await env.FILES.put(`uploads/${digest}.pdf`, pdf);
    const asked: string[] = [];
    const answers = (related: unknown[]) => apis({
      "api.datacite.org": () => { asked.push("datacite"); return Response.json(finiteChoicePreprint(related)); },
      "api.crossref.org": (url) => {
        asked.push(url.pathname === "/works" ? "search" : url.pathname);
        return url.pathname === "/works" ? Response.json(finiteChoiceSearch) : Response.json({ message: finiteChoicePopl });
      },
      "api.openalex.org": () => { asked.push("openalex"); return Response.json({ results: [] }); },
    });
    const lookup = async () => ok("POST", "/api/papers/lookup", { headers: account.headers, json: { identifier: { arxiv_id: "2405.19040v3" }, uploaded_name: "2405.19040v3.pdf", title_block: finiteChoiceBlock } });
    const published = { doi: "10.1145/3704849", title: "Finite-Choice Logic Programming", authors: JSON.stringify(finiteChoiceNames), journal: "POPL", year: 2025, as_printed: asPreprint };

    // arXiv's record names the POPL paper it is a version of: its DOI is asked about, no search made.
    answers([{ relationType: "IsVersionOf", relatedIdentifier: "10.1145/3704849", relatedIdentifierType: "DOI" }]);
    expect(await lookup()).toEqual(published);
    expect(asked).toEqual(["datacite", `/works/${encodeURIComponent("10.1145/3704849")}`]);

    // No link: the search by the preprint's title and names finds it.
    asked.length = 0;
    answers([]);
    expect(await lookup()).toEqual(published);
    expect(asked).toEqual(["datacite", "search"]);

    // The job, when the lookup was late, answers the same.
    const queued = await ok("POST", "/api/papers/uploaded", { headers: account.headers,
      json: { file_path: `${digest}.pdf`, uploaded_name: "2405.19040v3.pdf", identifier: { arxiv_id: "2405.19040v3" }, title_block: finiteChoiceBlock } });
    await woken(queued.job);
    expect((await ok("GET", `/api/jobs/${queued.job}`, { headers: account.headers })).result).toMatchObject(published);

    // Another arXiv DOI is a version of the preprint, not its publication;
    // a search that convinces of nothing leaves the preprint as it is.
    asked.length = 0;
    apis({
      "api.datacite.org": () => Response.json(finiteChoicePreprint([{ relationType: "IsVersionOf", relatedIdentifier: "10.48550/arXiv.2405.19040", relatedIdentifierType: "DOI" }])),
      "api.crossref.org": (url) => { asked.push(url.pathname); return Response.json({ message: { items: finiteChoiceSearch.message.items.slice(1) } }); },
      "api.openalex.org": () => { asked.push("openalex"); return Response.json({ results: [] }); },
    });
    expect(await lookup()).toEqual(asPreprint);
    expect(asked).toEqual(["/works", "openalex"]);

    // The edit form's re-read finds it too.
    answers([{ relationType: "IsVersionOf", relatedIdentifier: "10.1145/3704849", relatedIdentifierType: "DOI" }]);
    const paper = "5".repeat(64);
    await paperWithCopy(account, paper, "Finite-Choice Logic Programming", { filePath: "2405.19040v3.pdf" });
    await env.FILES.put("uploads/2405.19040v3.pdf", "%PDF-1.4\n%%EOF");
    expect(await ok("POST", `/api/papers/${paper.slice(0, 32)}/extract-metadata`, { headers: account.headers, json: { title_block: finiteChoiceBlock } }))
      .toMatchObject({ doi: "10.1145/3704849", journal: "POPL", year: 2025 });
  });

  it("asks the indexes about an identifier while the PDF goes up, and an upload that has its reading queues no job", async () => {
    const account = await register();
    const lookup = (identifier: unknown) => call("POST", "/api/papers/lookup", { headers: account.headers, json: { identifier, uploaded_name: "some_paper.pdf" } });
    const asked: string[] = [];
    apis({
      "api.crossref.org": (url) => { asked.push(url.pathname); return url.pathname.includes("2984511") ? Response.json(crossrefWork) : new Response("", { status: 404 }); },
      "api.datacite.org": () => { asked.push("datacite"); return new Response("", { status: 404 }); },
    });
    // Known: the form's fields, from the index alone; the PDF is not read.
    const known = await lookup({ doi: "10.1145/2984511.2984540" });
    expect(known.status).toBe(200);
    expect(await known.json()).toEqual({ doi: "10.1145/2984511.2984540", title: "Metamaterial Mechanisms",
      authors: JSON.stringify(["Alexandra Ion", "Patrick Baudisch"]), journal: "Proceedings of UIST '16", year: 2016 });
    expect(asked).toEqual([`/works/${encodeURIComponent("10.1145/2984511.2984540")}`]);
    // A PACMPL paper is known by its issue, the conference.
    apis({ "api.crossref.org": () => Response.json({ message: { ...crossrefWork.message, "container-title": ["Proceedings of the ACM on Programming Languages"], issue: "OOPSLA2" } }) });
    expect(await (await lookup({ doi: "10.1145/2984511.2984540" })).json()).toMatchObject({ journal: "OOPSLA" });
    apis({
      "api.crossref.org": (url) => { asked.push(url.pathname); return url.pathname.includes("2984511") ? Response.json(crossrefWork) : new Response("", { status: 404 }); },
      "api.datacite.org": () => { asked.push("datacite"); return new Response("", { status: 404 }); },
    });
    // Known to none: 404, and the upload's job reads the PDF as ever.
    expect((await lookup({ doi: "10.9999/nobody-knows" })).status).toBe(404);
    // Nothing to look up is a bad request, not a paper nobody knows.
    expect((await lookup({ doi: "not a doi" })).status).toBe(422);
    expect((await lookup(null)).status).toBe(422);
    // No index could answer: said as such, so the job is left to try again.
    apis({ "api.crossref.org": () => new Response("down", { status: 503 }), "api.openalex.org": () => new Response("down", { status: 500 }), "api.datacite.org": () => new Response("down", { status: 503 }) });
    expect((await lookup({ doi: "10.1145/2984511.2984540" })).status).toBe(503);

    // The upload that has its reading: no job, and the version Papol holds
    // of the same work named all the same.
    await aPaper(A_PAPER, "The Published Version");
    await exec("UPDATE papers SET doi = '10.1145/2984511.2984540' WHERE sha256 = ?", A_PAPER);
    const preprint = "%PDF-1.4 the preprint, looked up while it went up";
    const digest = await sha256(preprint);
    await env.FILES.put(`uploads/${digest}.pdf`, preprint);
    const jobsBefore = await count("jobs");
    const sent = await call("POST", "/api/papers/uploaded", { headers: account.headers,
      json: { file_path: `${digest}.pdf`, uploaded_name: "preprint.pdf", identifier: { doi: "10.1145/2984511.2984540" }, doi: "10.1145/2984511.2984540" } });
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual({ job: null, file_path: `${digest}.pdf`, sha256: digest,
      existing: { sha256: A_PAPER, title: "The Published Version", file_path: `${A_PAPER}.pdf` } });
    expect(await count("jobs")).toBe(jobsBefore);
    // Its bytes must still be in: a reading is no stand-in for the file.
    const missing = await call("POST", "/api/papers/uploaded", { headers: account.headers,
      json: { file_path: `${"9".repeat(64)}.pdf`, uploaded_name: "preprint.pdf", doi: "10.1145/2984511.2984540" } });
    expect(missing.status).toBe(404);
    // A malformed DOI is refused rather than taken for a reading.
    expect((await call("POST", "/api/papers/uploaded", { headers: account.headers,
      json: { file_path: `${digest}.pdf`, uploaded_name: "preprint.pdf", doi: "not a doi" } })).status).toBe(422);
  });

  it("names the version Papol already holds of the same work, by its DOI however it is spelt, and never the upload itself", async () => {
    const account = await register();
    // The version Papol holds, its DOI stored as somebody typed it.
    await aPaper(A_PAPER, "The Published Version");
    await exec("UPDATE papers SET doi = ' 10.1234/ABC.Def ' WHERE sha256 = ?", A_PAPER);
    await env.FILES.put(`uploads/${A_PAPER}.pdf`, pdf);
    const another = "%PDF-1.4 the preprint of the same work";
    const digest = await sha256(another);
    await env.FILES.put(`uploads/${digest}.pdf`, another);
    // Known to no index: the DOI stays as the browser read it, and is
    // compared without regard to case or the spaces around it.
    apis({ "api.crossref.org": () => new Response("", { status: 404 }), "api.openalex.org": () => new Response("", { status: 404 }) });
    const queue = (filePath: string) => ok("POST", "/api/papers/uploaded", { headers: account.headers,
      json: { file_path: filePath, uploaded_name: "preprint.pdf", identifier: { doi: "10.1234/abc.def" }, title_block: titleBlock({ title: "As Printed" }) } });
    const preprint = await queue(`${digest}.pdf`);
    await woken(preprint.job);
    const read = await ok("GET", `/api/jobs/${preprint.job}`, { headers: account.headers });
    expect(read.result).toMatchObject({ doi: "10.1234/abc.def", title: "As Printed", file_path: `${digest}.pdf`,
      existing: { sha256: A_PAPER, title: "The Published Version", file_path: `${A_PAPER}.pdf` } });

    // The same bytes again are that paper, not another version of it.
    const same = await queue(`${A_PAPER}.pdf`);
    await woken(same.job);
    expect((await ok("GET", `/api/jobs/${same.job}`, { headers: account.headers })).result.existing).toBeUndefined();

    // A paper let go of is no version to offer.
    await exec("UPDATE papers SET deleted_at = ? WHERE sha256 = ?", new Date().toISOString(), A_PAPER);
    const gone = await queue(`${digest}.pdf`);
    await woken(gone.job);
    expect((await ok("GET", `/api/jobs/${gone.job}`, { headers: account.headers })).result.existing).toBeUndefined();
  });
});

describe("saving, opening and editing", () => {
  async function stored(bytes = "%PDF-1.4 a paper"): Promise<string> {
    const digest = await sha256(bytes);
    await env.FILES.put(`uploads/${digest}.pdf`, bytes, { httpMetadata: { contentType: "application/pdf" } });
    return digest;
  }

  it("saves a paper with its copy, tags and first thought, and a second upload of the same bytes becomes a copy", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    const digest = await stored();
    const tag = await ok("POST", "/api/tags", { headers: ada.headers, json: { name: "methods" } });
    const saved = await ok("POST", "/api/papers", { headers: ada.headers, json: {
      title: "  Saved paper ", doi: "https://doi.org/10.1/saved", authors: '["Ada"]', year: 2020, file_path: `${digest}.pdf`,
      thought: "Worth it", summary: "Mine", tag_uuids: [tag.uuid], initial_comment: " First thought ",
    } });
    expect(saved).toMatchObject({ sha256: digest, title: "Saved paper", doi: "10.1/saved", thought: "Worth it", summary: "Mine", is_public: true,
      tags: [{ uuid: tag.uuid, name: "methods" }], shelf_uuid: await defaultShelf(ada), sharable_uuid: null });
    // The first thought is her own dig on the paper.
    expect(saved.anchors).toEqual([]);
    expect((await ok("GET", `/api/digs?subject=paper:${digest}`, { headers: ada.headers })).digs.map((d: any) => d.text)).toEqual(["First thought"]);
    expect(saved.also_read_by.map((u: any) => u.user.uuid)).toEqual([ada.uuid]);
    expect((await call("POST", "/api/papers", { headers: ada.headers, json: { title: "Again", file_path: `${digest}.pdf` } })).status).toBe(400);
    expect((await call("POST", "/api/papers", { headers: ada.headers, json: { title: "Nowhere", file_path: `${"0".repeat(64)}.pdf` } })).status).toBe(400);
    expect((await call("POST", "/api/papers", { headers: ada.headers, json: { title: "", file_path: `${digest}.pdf` } })).status).toBe(422);

    const theirs = await ok("POST", "/api/papers", { headers: grace.headers, json: { title: "Retitled by Grace", file_path: `${digest}.pdf` } });
    expect(theirs.title).toBe("Retitled by Grace");
    expect(theirs.also_read_by.map((u: any) => u.user.display_name)).toEqual(["Ada", "Grace"]);
    expect(await count("papers")).toBe(1);
    expect(await count("copies")).toBe(2);
    expect((await ok("GET", "/api/papers", { headers: ada.headers }))[0].title).toBe("Retitled by Grace");
  });

  it("revives the existing copy when a removed PDF is uploaded again", async () => {
    const account = await register();
    const digest = await stored("%PDF-1.4 uploaded, removed, and uploaded again");
    const first = await ok("POST", "/api/papers", { headers: account.headers, json: {
      title: "First reading", file_path: `${digest}.pdf`, summary: "Old summary",
    } });
    await ok("DELETE", `/api/papers/${digest.slice(0, 32)}`, { headers: account.headers });
    const tag = await ok("POST", "/api/tags", { headers: account.headers, json: { name: "reread" } });

    const again = await ok("POST", "/api/papers", { headers: account.headers, json: {
      title: "Second reading", file_path: `${digest}.pdf`, summary: "New summary", tag_uuids: [tag.uuid],
    } });

    expect(again).toMatchObject({ copy_uuid: first.copy_uuid, title: "Second reading", summary: "New summary",
      tags: [{ uuid: tag.uuid, name: "reread" }] });
    expect(await count("copies", "paper_sha256 = ? AND user_uuid = ?", digest, account.uuid)).toBe(1);
    expect(await row("SELECT deleted_at FROM copies WHERE uuid = ?", first.copy_uuid)).toEqual({ deleted_at: null });
  });

  it("offers the known version: taking it makes a copy of that paper and lets the upload go, keeping this one makes a paper of its own", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    const published = await stored("%PDF-1.4 the published version");
    await ok("POST", "/api/papers", { headers: ada.headers, json: { title: "The Published Version", doi: "10.1234/abc.def", file_path: `${published}.pdf` } });

    // Grace uploaded a preprint of the same work and took the version Papol
    // holds: her copy is of that paper, and her upload is let go of.
    const preprint = await stored("%PDF-1.4 the preprint");
    const took = await ok("POST", "/api/papers", { headers: grace.headers, json: {
      title: "The Published Version", doi: "10.1234/abc.def", file_path: `${published}.pdf`, discard_file_path: `${preprint}.pdf`,
    } });
    expect(took.sha256).toBe(published);
    expect(took.also_read_by.map((u: any) => u.user.display_name)).toEqual(["Ada", "Grace"]);
    expect(await count("papers")).toBe(1);
    expect(await env.FILES.head(`uploads/${preprint}.pdf`)).toBeNull();
    expect(await env.FILES.head(`uploads/${published}.pdf`)).not.toBeNull();

    // An upload still being read, or one that is some paper's file, is not let go of.
    const reading = await stored("%PDF-1.4 still being read");
    await exec("INSERT INTO jobs (uuid, kind, payload, status, user_uuid, attempts, run_at, created_at) VALUES (?, 'extract_metadata', ?, 'queued', ?, 0, ?, ?)",
      uuid(), JSON.stringify({ file_path: `${reading}.pdf` }), grace.uuid, new Date().toISOString(), new Date().toISOString());
    const reviewed = { title: "The Published Version", doi: "10.1234/abc.def", file_path: `${published}.pdf` };
    const third = await register("third@example.test", "Third");
    await ok("POST", "/api/papers", { headers: third.headers, json: { ...reviewed, discard_file_path: `${reading}.pdf` } });
    expect(await env.FILES.head(`uploads/${reading}.pdf`)).not.toBeNull();
    const fourth = await register("fourth@example.test", "Fourth");
    await ok("POST", "/api/papers", { headers: fourth.headers, json: { ...reviewed, discard_file_path: `${published}.pdf` } });
    expect(await env.FILES.head(`uploads/${published}.pdf`)).not.toBeNull();
    expect((await call("POST", "/api/papers", { headers: (await register()).headers, json: { title: "x", file_path: `${published}.pdf`, discard_file_path: "not-a-file" } })).status).toBe(422);

    // Keeping this version: a paper of its own under its own hash, the
    // same DOI and all — the PDF is the identity, and a DOI has versions.
    const kept = await stored("%PDF-1.4 the camera-ready");
    const own = await ok("POST", "/api/papers", { headers: grace.headers, json: { title: "The Camera-Ready", doi: "10.1234/abc.def", file_path: `${kept}.pdf` } });
    expect(own.sha256).toBe(kept);
    expect(await rows("SELECT sha256 FROM papers WHERE doi = '10.1234/abc.def' ORDER BY created_at")).toEqual([{ sha256: published }, { sha256: kept }]);
    expect(await env.FILES.head(`uploads/${kept}.pdf`)).not.toBeNull();
  });

  it("keeps the keeper's summary theirs and does not name them when they do not display it", async () => {
    const keeper = await register("keeper@example.test", "Ada"), other = await register("other@example.test", "Grace");
    const digest = "a".repeat(64);
    const privateShelf = (await row("SELECT uuid FROM shelves WHERE user_uuid = ? AND is_public = 0", keeper.uuid))!.uuid;
    const copy = await paperWithCopy(keeper, digest, "On a paper nobody owns", { shelfUuid: privateShelf });
    await exec("UPDATE copies SET summary = 'Mine alone' WHERE uuid = ?", copy);
    const page = await ok("GET", `/api/papers/${digest.slice(0, 32)}`, { headers: other.headers });
    expect(page.summary).toBeNull();
    expect(page.copy_uuid).toBeNull();
    expect(page.also_read_by).toEqual([]);
    expect((await call("GET", `/api/papers/${digest.slice(0, 32)}`)).status).toBe(401);
  });

  it("takes a copy, lets it go without taking the paper out of Papol, and revives it when taken again", async () => {
    const account = await register();
    await aPaper("b".repeat(64), "Held by nobody");
    const name = "b".repeat(32);
    const added = await ok("POST", `/api/papers/${name}/add-to-nook`, { headers: account.headers });
    expect(added.copy_uuid).not.toBeNull();
    expect((await call("POST", `/api/papers/${name}/add-to-nook`, { headers: account.headers })).status).toBe(400);
    await ok("POST", `/api/papers/${name}/annotations`, { headers: account.headers, json: {} }).catch(() => null); // not this PR's route
    expect((await ok("DELETE", `/api/papers/${name}`, { headers: account.headers })).message).toBe("Paper removed from your nook");
    expect((await ok("GET", "/api/papers", { headers: account.headers })).map((p: any) => p.sha256)).toEqual(["b".repeat(64)]);
    expect((await ok("GET", `/api/papers/${name}`, { headers: account.headers })).copy_uuid).toBeNull();
    const again = await ok("POST", `/api/papers/${name}/add-to-nook`, { headers: account.headers });
    expect(again.copy_uuid).toBe(added.copy_uuid);
    expect(await count("copies")).toBe(1);
    expect((await call("DELETE", `/api/papers/${name}`, { headers: (await register()).headers })).status).toBe(403);
  });

  it("edits the paper for everyone and the copy for its keeper, each held to the form's shape", async () => {
    const account = await register();
    const digest = "9".repeat(64);
    await paperWithCopy(account, digest, "Agreed paper", { shelfUuid: await defaultShelf(account) });
    const name = digest.slice(0, 32);
    for (const refused of [{ title: "t".repeat(501) }, { title: "" }, { year: 99999 }]) {
      expect((await call("PUT", `/api/papers/${name}`, { headers: account.headers, json: refused })).status, JSON.stringify(refused)).toBe(422);
    }
    expect((await row("SELECT title FROM papers WHERE sha256 = ?", digest))).toEqual({ title: "Agreed paper" });
    const tag = await ok("POST", "/api/tags", { headers: account.headers, json: { name: "seen" } });
    const edited = await ok("PUT", `/api/papers/${name}`, { headers: account.headers, json: {
      title: " Corrected ", year: 2021, thought: "Read on the train", is_public: false, tag_uuids: [tag.uuid],
    } });
    expect(edited).toMatchObject({ title: "Corrected", year: 2021, thought: "Read on the train", is_public: false, tags: [{ uuid: tag.uuid, name: "seen" }] });
    expect(edited.shelf_uuid).toBe((await row("SELECT uuid FROM shelves WHERE user_uuid = ? AND is_public = 0", account.uuid))!.uuid);
    const back = await ok("PUT", `/api/papers/${name}`, { headers: account.headers, json: { shelf_uuid: await defaultShelf(account), tag_uuids: [] } });
    expect(back).toMatchObject({ is_public: true, tags: [] });
    // Metadata is everyone's to edit; the copy is only its keeper's.
    const other = await register();
    expect((await ok("PUT", `/api/papers/${name}`, { headers: other.headers, json: { journal: "Nature" } })).journal).toBe("Nature");
    expect((await call("PUT", `/api/papers/${name}`, { headers: other.headers, json: { thought: "not mine" } })).status).toBe(403);
    // Every edit of the copy is a version a replica hears of.
    expect(await count("_server_change_log", "table_name = 'copies'")).toBe(2);
  });

  it("opens the viewer's paper only for a user who keeps it", async () => {
    const keeper = await register(), other = await register();
    const digest = "5".repeat(64);
    await paperWithCopy(keeper, digest, "Viewed");
    expect((await ok("GET", `/api/viewer/${digest}`, { headers: keeper.headers })).sha256).toBe(digest);
    expect((await call("GET", `/api/viewer/${digest}`, { headers: other.headers })).status).toBe(403);
    expect((await call("GET", `/api/viewer/${digest}`)).status).toBe(401);
    expect((await call("GET", `/api/viewer/${"6".repeat(64)}`, { headers: keeper.headers })).status).toBe(404);
  });

  it("hands a paper's PDF to a reader who is signed in, whole or by the piece, and to nobody who is not", async () => {
    const digest = await stored("%PDF-1.4 served");
    const keeper = await register(), other = await register();
    await paperWithCopy(keeper, digest, "Served");
    // The digest alone, which every link to the paper shows, opens nothing.
    expect((await call("GET", `/uploads/${digest}.pdf`)).status).toBe(401);
    expect((await call("HEAD", `/uploads/${digest}.pdf`)).status).toBe(401);
    expect((await call("GET", `/uploads/${digest}.pdf`, { headers: { authorization: "Bearer not-a-session" } })).status).toBe(401);
    // Whoever is answered with the paper is told where its file is: a plain address, which asks who is asking.
    const address: string = (await ok("GET", `/api/viewer/${digest}`, { headers: keeper.headers })).file_url;
    expect(address).toBe(`/uploads/${digest}.pdf`);
    expect((await ok("GET", `/api/papers/${digest.slice(0, 32)}`, { headers: keeper.headers })).file_url).toBe(address);
    const served = await call("GET", address, { headers: keeper.headers });
    expect(served.status).toBe(200);
    expect(await served.text()).toBe("%PDF-1.4 served");
    expect(served.headers.get("content-type")).toBe("application/pdf");
    expect(served.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    // What the browser kept for one reader is not handed to a request without their token.
    expect(served.headers.get("vary")).toBe("Authorization, X-Papol-Share");
    expect(served.headers.get("accept-ranges")).toBe("bytes");
    expect((await call("HEAD", address, { headers: keeper.headers })).status).toBe(200);
    // Any signed-in reader may open any paper Papol holds, so its file is theirs to read too.
    expect((await call("GET", address, { headers: other.headers })).status).toBe(200);
    // A PDF is read a piece at a time.
    const piece = await call("GET", address, { headers: { ...keeper.headers, range: "bytes=1-3" } });
    expect(piece.status).toBe(206);
    expect(await piece.text()).toBe("PDF");
    expect(piece.headers.get("content-range")).toBe("bytes 1-3/15");
    expect(piece.headers.get("content-length")).toBe("3");
    const tail = await call("GET", address, { headers: { ...keeper.headers, range: "bytes=-6" } });
    expect(await tail.text()).toBe("served");
    expect(tail.headers.get("content-range")).toBe("bytes 9-14/15");
    // A reader who has it already is told so.
    expect((await call("GET", address, { headers: { ...keeper.headers, "if-none-match": served.headers.get("etag")! } })).status).toBe(304);
    // A session ended is a reader no longer.
    await ok("POST", "/api/auth/logout", { headers: keeper.headers });
    expect((await call("GET", address, { headers: keeper.headers })).status).toBe(401);
  });

  it("hands it to whoever holds a live share link to that paper, the one way in without an account", async () => {
    const digest = await stored("%PDF-1.4 handed on"), elsewhere = await stored("%PDF-1.4 not handed on");
    const ada = await register();
    await paperWithCopy(ada, digest, "Handed on");
    await paperWithCopy(ada, elsewhere, "Not handed on");
    await env.FILES.put(`uploads/${digest}.ocr.json`, "{}", { httpMetadata: { contentType: "application/json" } });
    const link = await ok("POST", `/api/papers/${digest.slice(0, 32)}/sharable`, { headers: ada.headers, json: { include_annotations: true } });
    const by = { "x-papol-share": link.uuid };
    const read = await call("GET", `/uploads/${digest}.pdf`, { headers: by });
    expect([read.status, await read.text()]).toEqual([200, "%PDF-1.4 handed on"]);
    // The words kept beside the PDF are the paper's too.
    expect((await call("GET", `/uploads/${digest}.ocr.json`, { headers: by })).status).toBe(200);
    // A link opens its own paper and no other; a made-up one opens nothing.
    expect((await call("GET", `/uploads/${elsewhere}.pdf`, { headers: by })).status).toBe(401);
    expect((await call("GET", `/uploads/${digest}.pdf`, { headers: { "x-papol-share": "AAAAAAAAAA" } })).status).toBe(401);
    // Taken back, it opens nothing again.
    await ok("DELETE", `/api/sharables/${link.uuid}`, { headers: ada.headers });
    expect((await call("GET", `/uploads/${digest}.pdf`, { headers: by })).status).toBe(401);
  });

  it("serves only a paper's own files from the uploads area, and a picture to anyone", async () => {
    const digest = await stored("%PDF-1.4 beside");
    const reader = await register();
    // What the aids were written from is kept beside the PDF and is nobody's to fetch.
    await env.FILES.put(`uploads/${digest}.aids-source.json`, "{}");
    expect((await call("GET", `/uploads/${digest}.aids-source.json`, { headers: reader.headers })).status).toBe(404);
    expect((await call("GET", "/uploads/not%20a%20key.pdf", { headers: reader.headers })).status).toBe(404);
    expect((await call("GET", "/uploads/nowhere.pdf", { headers: reader.headers })).status).toBe(404);
    // A file that is not there.
    expect((await call("GET", `/uploads/${"8".repeat(64)}.pdf`, { headers: reader.headers })).status).toBe(404);
    await env.FILES.put("uploads/avatars/me.png", new Uint8Array(3), { httpMetadata: { contentType: "image/png" } });
    const picture = await call("GET", "/uploads/avatars/me.png");
    expect(picture.status).toBe(200);
    expect(picture.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect((await call("GET", "/uploads/avatars/nobody.png")).status).toBe(404);
    // A picture in a letter is a mail app's to show; nothing else in the bucket is reached that way.
    const name = `${"9".repeat(64)}.gif`;
    await env.FILES.put(`admin/${name}`, new Uint8Array(5), { httpMetadata: { contentType: "image/gif" } });
    const shown = await call("GET", `/letter-pictures/${name}`);
    expect([shown.status, shown.headers.get("content-type"), shown.headers.get("content-length")]).toEqual([200, "image/gif", "5"]);
    expect((await call("GET", `/letter-pictures/${digest}.pdf`)).status).toBe(404);
    expect((await call("GET", `/letter-pictures/${"a".repeat(64)}.gif`)).status).toBe(404);
  });

  it("lets a page on another origin read with its token, as the Mac app's pages do", async () => {
    const digest = await stored("%PDF-1.4 abroad");
    const reader = await register();
    const asked = await call("OPTIONS", `/uploads/${digest}.pdf`, { headers: { origin: "tauri://localhost", "access-control-request-method": "GET", "access-control-request-headers": "authorization,range" } });
    expect(asked.status).toBe(204);
    expect(asked.headers.get("access-control-allow-origin")).toBe("*");
    expect(asked.headers.get("access-control-allow-headers")).toContain("Authorization");
    expect(asked.headers.get("access-control-allow-headers")).toContain("X-Papol-Share");
    expect(asked.headers.get("access-control-allow-headers")).toContain("Range");
    const read = await call("GET", `/uploads/${digest}.pdf`, { headers: { ...reader.headers, origin: "tauri://localhost", range: "bytes=0-3" } });
    expect([read.status, read.headers.get("access-control-allow-origin")]).toEqual([206, "*"]);
    expect(read.headers.get("access-control-expose-headers")).toContain("Content-Range");
    // The answer carries no leave to send a cookie: the token in the request is all it asks.
    expect(read.headers.get("access-control-allow-credentials")).toBeNull();
  });
});
