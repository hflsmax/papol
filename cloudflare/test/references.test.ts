// The bibliography: the lookup that turns a printed reference into a
// work, and the viewer's routes.
import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import { summarizeCrossref, summarizeOpenalex, yearNamed } from "../src/papers/bibliography";
import { bibliographyCard, type Reference } from "../src/papers/references";
import { contextOf, isTheWork, merge, resolve, titleMatches } from "../src/papers/resolve";
import { normalizeTitle } from "../src/papers/reading";
import { call, count, defaultShelf, exec, ok, paperWithCopy, register, type Account, type Json } from "./helpers";

const PDF = "c".repeat(64);
const OTHER = "d".repeat(64);

// The services beyond Papol, stood in for by host.
function hosts(answers: Record<string, (url: URL, init?: RequestInit) => Response | Promise<Response>>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push(url.hostname + url.pathname);
    const answer = answers[url.hostname];
    return answer ? answer(url, init) : new Response("no such host", { status: 502 });
  });
  return calls;
}
const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// ------------------------------------------------------------ the title

describe("a title block's title", () => {
  it("loses display-only all-caps styling and keeps an acronym and an X-name", () => {
    expect(normalizeTitle("THE MEANING OF MEMORY SAFETY")).toBe("The Meaning of Memory Safety");
    expect(normalizeTitle("XGRAMMAR: FLEXIBLE AND EFFICIENT STRUCTURED GENERATION FOR LLMS")).toBe("XGrammar: Flexible and Efficient Structured Generation for LLMS");
    expect(normalizeTitle("Attention Is All You Need")).toBe("Attention Is All You Need");
  });
});

// ----------------------------------------------------------- the lookup

const printed = (overrides: Partial<Reference> = {}): Reference => ({
  uuid: "reference-1", paper_sha256: PDF, key: "b0", index: 0, raw: "Vaswani et al. Attention Is All You Need. 2017.", title: "Attention Is All You Need", year: 2017,
  authors: null, journal: null, doi: null, arxiv_id: null, resolved_status: null, resolved_at: null, resolution: null, ...overrides,
});
const openalexWork = (title: string, year: number, extra: Record<string, unknown> = {}) => ({ display_name: title, publication_year: year, authorships: [{ author: { display_name: /Mistral/.test(title) ? "Albert Q. Jiang" : /KinetiX/.test(title) ? "A. Author" : "Ashish Vaswani" } }], ...extra });
const crossrefItems = (...items: Record<string, unknown>[]) => jsonResponse({ message: { items } });

describe("resolving a reference", () => {
  it("takes an identifier over any search, whether the rules read it or it sits in the raw string as an arXiv URL", async () => {
    const calls = hosts({ "api.openalex.org": (url) => {
      const doi = decodeURIComponent(url.pathname.split("doi:")[1]);
      return jsonResponse(doi.includes("arxiv") ? openalexWork("Mistral 7B", 2023, { doi: `https://doi.org/${doi}` }) : openalexWork("Attention Is All You Need", 2017, { doi: `https://doi.org/${doi}` }));
    } });
    const byDoi = await resolve(env, printed({ doi: "10.example/paper" }));
    expect(byDoi.status).toBe("ok");
    expect(byDoi.summary?.title).toBe("Attention Is All You Need");
    const byArxiv = await resolve(env, printed({ raw: "Jiang et al. Mistral 7B. URL https: //arxiv.org/abs/2310.06825.", title: "Mistral", year: 2023 }));
    expect(byArxiv.status).toBe("ok");
    expect(calls).toEqual(["api.openalex.org/works/doi:10.example%2Fpaper", "api.openalex.org/works/doi:10.48550%2Farxiv.2310.06825"]);
  });

  it("takes an exact-year CrossRef match without a metered search, enriched from OpenAlex without losing its identity", async () => {
    const calls = hosts({
      "api.crossref.org": () => crossrefItems({ DOI: "10.1/attention", title: ["Attention Is All You Need"], author: [{ given: "Ashish", family: "Vaswani" }], issued: { "date-parts": [[2017]] }, "container-title": ["NeurIPS"] }),
      "api.openalex.org": () => jsonResponse(openalexWork("Attention Is All You Need", 2017, { doi: "https://doi.org/10.1/attention", cited_by_count: 90000, abstract_inverted_index: { The: [0], dominant: [1] } })),
    });
    const outcome = await resolve(env, printed());
    // The richer record leads, but CrossRef's venue survives where OpenAlex has none.
    expect(outcome.summary).toMatchObject({ doi: "10.1/attention", venue: "NeurIPS", citations: 90000, abstract: "The dominant", source: "openalex" });
    expect(calls).toEqual(["api.crossref.org/works", "api.openalex.org/works/doi:10.1%2Fattention"]);
  });

  it("asks CrossRef for a work's subtitle, where a one-word title keeps the rest of its name", async () => {
    // CrossRef answers only the fields it is asked for, and files "Halide: a
    // language and compiler …" as the title "Halide" and a subtitle.
    const halide: Record<string, unknown> = { DOI: "10.1145/2491956.2462176", title: ["Halide"], subtitle: ["a language and compiler for optimizing parallelism, locality, and recomputation in image processing pipelines"], author: [{ given: "Jonathan", family: "Ragan-Kelley" }], issued: { "date-parts": [[2013]] } };
    hosts({
      "api.crossref.org": (url) => crossrefItems(Object.fromEntries((url.searchParams.get("select") ?? "").split(",").filter((field) => field in halide).map((field) => [field, halide[field]]))),
      "api.openalex.org": () => jsonResponse({}, 404),
    });
    const outcome = await resolve(env, printed({ title: null, year: null, raw: "Jonathan Ragan-Kelley, Connelly Barnes, Andrew Adams, Sylvain Paris, Frédo Durand, and Saman Amarasinghe. 2013. Halide: A Language and Compiler for Optimizing Parallelism, Locality, and Recomputation in Image Processing Pipelines. In PLDI ’13. doi:10.1145/2491956.2462176" }));
    expect(outcome.summary).toMatchObject({ doi: "10.1145/2491956.2462176", title: "Halide: a language and compiler for optimizing parallelism, locality, and recomputation in image processing pipelines" });
  });

  it("lets an OpenAlex search beat a wrong-year CrossRef result, and reports an error rather than a miss when an index was down", async () => {
    hosts({
      "api.crossref.org": () => crossrefItems({ DOI: "10.1/cacm", title: ["Attention Is All You Need"], author: [{ given: "Ashish", family: "Vaswani" }], issued: { "date-parts": [[2021]] } }),
      "api.openalex.org": (url) => url.pathname === "/works" ? jsonResponse({ results: [openalexWork("Attention is all you need", 2017)] }) : jsonResponse({}, 404),
    });
    const outcome = await resolve(env, printed());
    expect(outcome.status).toBe("ok");
    expect(outcome.summary).toMatchObject({ year: 2017, source: "openalex" });

    hosts({ "api.crossref.org": () => new Response("down", { status: 503 }), "api.openalex.org": () => jsonResponse({ message: "spent" }, 429) });
    expect((await resolve(env, printed())).status).toBe("error");
    hosts({ "api.crossref.org": () => crossrefItems(), "api.openalex.org": () => jsonResponse({ results: [] }) });
    expect((await resolve(env, printed())).status).toBe("miss");
  });

  it("takes a result whose title and an author are in the printed line, whatever year was read off it", async () => {
    // The report's number read as the year: "June 1992. TR 92-1852."
    const reppy = { raw: "John Hamilton Reppy. Higher-order Concurrency. PhD thesis, Cornell University, Ithaca, NY, June 1992. TR 92-1852.", title: "Higher-order Concurrency", year: 1852 };
    const by = (title: string, year: number, ...authors: string[]) => openalexWork(title, year, { authorships: authors.map((display_name) => ({ author: { display_name } })) });
    const answering = (...works: Record<string, unknown>[]) => hosts({ "api.crossref.org": () => crossrefItems(), "api.openalex.org": (url) => url.pathname === "/works" ? jsonResponse({ results: works }) : jsonResponse({}, 404) });

    answering(by("Higher-order concurrency", 1992, "John H. Reppy"));
    expect((await resolve(env, printed(reppy))).summary).toMatchObject({ title: "Higher-order concurrency", year: 1992, authors: ["John H. Reppy"] });
    // Someone else's work of the same title is not it.
    answering(by("Higher-order concurrency", 1992, "Someone Else"));
    expect((await resolve(env, printed(reppy))).status).toBe("miss");
    // Of two that are, the one nearer the printed year.
    answering(by("Higher-order concurrency", 2007, "John H. Reppy"), by("Higher-order concurrency", 1993, "John H. Reppy"));
    expect((await resolve(env, printed({ ...reppy, year: 1992 }))).summary).toMatchObject({ year: 1993 });

    const context = contextOf({ raw: "[Genesereth and Bj¨ornsson, 2013] Michael Genesereth and Yngvi Bj¨ornsson. The international general game playing competition. AI Magazine, 34(2):107–111, 2013.", title: "The international general game playing competition", year: 2013 });
    const summary = (authors: string[]) => ({ title: "The International General Game Playing Competition", authors, year: 2013, venue: null, abstract: null, citations: null, doi: null, url: null, pdf_url: null, source: "openalex" as const });
    expect(isTheWork(context, summary(["Yngvi Björnsson"]))).toBe(true);
    expect(isTheWork(context, summary(["Genesereth, Michael"]))).toBe(true);
    // A record that names nobody (a proceedings volume, a masthead) is not it.
    expect(isTheWork(context, summary([]))).toBe(false);
    expect(isTheWork(context, summary(["Stephan Schiffel", "Michael Thielscher"]))).toBe(false);
  });

  it("dates a paper its publisher gave no date by the year its proceedings are named for, not by when its record was filed", async () => {
    // CrossRef has no date for the 1998 Oakland paper, and OpenAlex gives the year IEEE filed it.
    const myers = { raw: "Andrew C. Myers and Barbara Liskov. Complete, safe information flow with decentralized labels. In Proc. IEEE Symposium on Security and Privacy, Oakland, CA, USA, May 1998.", title: "Complete, safe information flow with decentralized labels", year: 1998 };
    const oakland = "Proceedings. 1998 IEEE Symposium on Security and Privacy (Cat. No.98CB36186)";
    const undated = { issued: { "date-parts": [[null]] }, created: { "date-parts": [[2002, 11, 27]] } };
    const calls = hosts({
      "api.crossref.org": () => crossrefItems({ DOI: "10.1109/secpri.1998.674834", title: [myers.title], author: [{ given: "A.C.", family: "Myers" }, { given: "B.", family: "Liskov" }], ...undated, event: { name: oakland, acronym: "SECPRI-98" }, "container-title": [oakland] }),
      "api.openalex.org": () => jsonResponse(openalexWork(myers.title, 2002, { doi: "https://doi.org/10.1109/secpri.1998.674834", authorships: [{ author: { display_name: "Andrew C. Myers" } }], cited_by_count: 141 })),
    });
    expect((await resolve(env, printed(myers))).summary).toMatchObject({ doi: "10.1109/secpri.1998.674834", year: 1998, citations: 141 });
    // Being of the printed year, it needed no metered search.
    expect(calls).toEqual(["api.crossref.org/works", "api.openalex.org/works/doi:10.1109%2Fsecpri.1998.674834"]);

    expect(yearNamed({ ...undated, event: { name: oakland } })).toBe(1998);
    // Two digits after a name, of the century the filing allows.
    expect(yearNamed({ created: { "date-parts": [[2006, 10, 11]] }, event: { name: "20th Annual IEEE Symposium on Logic in Computer Science (LICS' 05)" } })).toBe(2005);
    expect(yearNamed({ created: { "date-parts": [[2002]] }, "container-title": ["Proceedings of POPL ’87"] })).toBe(1987);
    expect(yearNamed({ created: { "date-parts": [[2016, 12, 22]] }, event: { name: "POPL '17: The 44th Annual ACM SIGPLAN Symposium on Principles of Programming Languages" } })).toBe(2017);
    // No year, two years, a year well after the filing, a catalogue or version number: nothing.
    expect(yearNamed({ ...undated, "container-title": ["IEEE Symposium on Security and Privacy (Cat. No.98CB36186)"] })).toBeNull();
    expect(yearNamed({ ...undated, event: { name: "Selected papers, 1996" }, "container-title": ["Proceedings 1998"] })).toBeNull();
    expect(yearNamed({ ...undated, event: { name: "Visions of 2020" } })).toBeNull();
    expect(yearNamed({ ...undated, event: { name: "Standard 1076.2000 Workshop" } })).toBeNull();
    // A date the publisher did give is the date.
    expect(summarizeCrossref({ title: ["T"], issued: { "date-parts": [[1999, 1]] }, event: { name: oakland } }).year).toBe(1999);
  });

  it("matches titles by containment, strictly when short, and keeps the more informative title when merging", () => {
    const raw = "Y. Zhang, Structured attention networks, ICLR 2017.";
    expect(titleMatches("Graph Attention Networks", raw, "Structured attention networks")).toBe(false);
    expect(titleMatches("Structured attention networks", raw, null)).toBe(true);
    expect(titleMatches("A general-purpose language model for code", "A generalpurpose language model for code, 2023", null)).toBe(true);
    expect(titleMatches("MLC", "MLC team. WebLLM, 2023. https://github.com/mlc-ai/web-llm", null)).toBe(false);
    expect(titleMatches("WebLLM", "MLC team. WebLLM, 2023.", "WebLLM")).toBe(true);
    const merged = merge(
      { title: "Emscripten", authors: [], year: 2011, venue: null, abstract: null, citations: 12, doi: null, url: null, pdf_url: null, source: "openalex" },
      { title: "Emscripten: an LLVM-to-JavaScript compiler", authors: ["Alon Zakai"], year: 2011, venue: "OOPSLA", abstract: null, citations: null, doi: "10.1/e", url: null, pdf_url: null, source: "crossref" },
    );
    expect(merged).toMatchObject({ title: "Emscripten: an LLVM-to-JavaScript compiler", authors: ["Alon Zakai"], venue: "OOPSLA", citations: 12, doi: "10.1/e" });
  });


  it("gives an unindexed web reference an honest card, inferring the repository and the year", () => {
    expect(bibliographyCard(printed({ raw: "MLC team. WebLLM, 2023b. URL https://github. com/mlc-ai/web-llm.", title: null, year: 2023 })))
      .toMatchObject({ title: "mlc-ai/web-llm", year: 2023, url: "https://github.com/mlc-ai/web-llm", source: "bibliography" });
    expect(bibliographyCard(printed({ raw: "Chaudhary, S. Code alpaca. https://github.com/ sahil280114/codealpaca , 2023.", title: null, year: null })))
      .toMatchObject({ title: "sahil280114/codealpaca", year: 2023, url: "https://github.com/sahil280114/codealpaca" });
    expect(bibliographyCard(printed({ raw: "Li et al. StarCoder. arXiv:2305.06161, 2023.", title: null, year: null })))
      .toMatchObject({ url: "https://arxiv.org/abs/2305.06161", year: 2023 });
  });
});

// ----------------------------------------------------------- the routes

async function kept(user: Account, digest = PDF, title = "KinetiX") {
  await paperWithCopy(user, digest, title, { shelfUuid: await defaultShelf(user) });
  await env.FILES.put(`uploads/${digest}.pdf`, new TextEncoder().encode("%PDF-1.4"));
}

describe("the viewer's references", () => {
  it("look up a reference the viewer read itself, keeping what was found by what is printed", async () => {
    const ada = await register();
    await kept(ada);
    await kept(ada, OTHER, "Another");
    let asked = 0;
    hosts({
      "api.crossref.org": () => { asked += 1; return crossrefItems({ DOI: "10.1/attention", title: ["Attention Is All You Need"], author: [{ given: "Ashish", family: "Vaswani" }], issued: { "date-parts": [[2017]] }, "container-title": ["NeurIPS"] }); },
      "api.openalex.org": () => jsonResponse({}, 404),
    });
    const attention = { key: "b0", index: 0, raw: "Vaswani  et al. Attention Is All You Need.\n2017.", title: "Attention Is All You Need", authors: ["A. Vaswani"], year: 2017 };
    // Whoever may read the paper may have what it cites looked up.
    const opened = await ok("POST", `/api/viewer-references/${PDF}/resolve`, { json: attention });
    expect(opened).toMatchObject({ key: "b0", raw: "Vaswani et al. Attention Is All You Need. 2017.", resolved_status: "ok", resolution: { title: "Attention Is All You Need", venue: "NeurIPS" } });
    expect(await count("paper_references", "paper_sha256 = ?", PDF)).toBe(1);
    // The same printed words, however the rules number them now, are the
    // same reference, and are not looked up again.
    expect(await ok("POST", `/api/viewer-references/${PDF}/resolve`, { headers: ada.headers, json: { ...attention, key: "b3", index: 3 } })).toMatchObject({ uuid: opened.uuid, resolved_status: "ok" });
    expect(asked).toBe(1);
    expect(await count("paper_references", "paper_sha256 = ?", PDF)).toBe(1);
    // A reference the indexes do not know keeps its printed words.
    expect(await ok("POST", `/api/viewer-references/${PDF}/resolve`, { json: { key: "b1", index: 1, raw: "Knuth D. The art of computer programming." } }))
      .toMatchObject({ resolved_status: "bibliography", resolution: { source: "bibliography" } });

    // A link opens one file, and it is not a key to every other PDF.
    const link = await ok("POST", `/api/papers/${PDF.slice(0, 32)}/sharable`, { headers: ada.headers, json: { include_annotations: true } });
    expect((await ok("POST", `/api/viewer-references/${PDF}/resolve?share=${link.uuid}`, { json: attention })).uuid).toBe(opened.uuid);
    expect((await call("POST", `/api/viewer-references/${OTHER}/resolve?share=${link.uuid}`, { json: attention })).status).toBe(404);
    expect((await call("POST", `/api/viewer-references/${"9".repeat(64)}/resolve`, { json: attention })).status).toBe(404);
    expect((await call("POST", `/api/viewer-references/${PDF}/resolve`, { json: { ...attention, raw: "x" } })).status).toBe(422);
    expect((await call("POST", `/api/viewer-references/${PDF}/resolve`, { json: { ...attention, authors: "A. Vaswani" } })).status).toBe(422);
  });

  it("describe the paper being viewed from the indexes, or from what the paper says of itself", async () => {
    const ada = await register();
    await kept(ada);
    await exec("UPDATE papers SET doi = '10.1/kinetix', year = 2024, authors = '[\"A. Author\"]', journal = 'SIGGRAPH' WHERE sha256 = ?", PDF);
    hosts({ "api.openalex.org": () => jsonResponse(openalexWork("KinetiX", 2024, { doi: "https://doi.org/10.1/kinetix", cited_by_count: 3 })) });
    expect(await ok("GET", `/api/viewer/${PDF}/info`, { headers: ada.headers })).toMatchObject({ title: "KinetiX", year: 2024, citations: 3, doi: "10.1/kinetix" });
    hosts({ "api.openalex.org": () => jsonResponse({}, 404), "api.crossref.org": () => crossrefItems() });
    expect(await ok("GET", `/api/viewer/${PDF}/info`, { headers: ada.headers })).toMatchObject({ title: "KinetiX", authors: ["A. Author"], venue: "SIGGRAPH", url: "https://doi.org/10.1/kinetix" });
    // The paper's own venue over the index's; a PACMPL issue is the conference.
    await exec("UPDATE papers SET journal = NULL WHERE sha256 = ?", PDF);
    const pacmpl = { source: { display_name: "Proceedings of the ACM on Programming Languages", type: "journal" } };
    hosts({ "api.openalex.org": () => jsonResponse(openalexWork("KinetiX", 2024, { doi: "https://doi.org/10.1/kinetix", primary_location: pacmpl, locations: [pacmpl], biblio: { issue: "ICFP" } })) });
    expect((await ok("GET", `/api/viewer/${PDF}/info`, { headers: ada.headers })).venue).toBe("ICFP");
    // What a paper is is public, as the paper itself is to whoever holds
    // its digest.
    expect((await ok("GET", `/api/viewer/${PDF}/info`)).title).toBe("KinetiX");
  });
});
