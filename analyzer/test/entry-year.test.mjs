// A bibliography entry's year, where the entry prints other four-digit
// numbers beside it: a report's number, a series' volume, a page.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `papol-entry-year-${process.pid}.mjs`);
await esbuild.build({ entryPoints: [path.join(here, "../src/rules/bibliography.ts")], outfile: out, bundle: true, platform: "node", format: "esm", logLevel: "error" });
const { parseEntry } = await import(pathToFileURL(out).href);

const cases = [
  // The entry this was fixed for: the report's number was read as 1852.
  ["John Hamilton Reppy. Higher-order Concurrency. PhD thesis, Cornell University, Ithaca, NY, June 1992. TR 92-1852.", 1992, "field.year-month"],
  ["J. H. Reppy. Higher-order concurrency. Technical Report TR 92-1852, Cornell University, 1992.", 1992, "field.year-any"],
  ["A. Author. A title. Cornell University, 1992. Technical Report 1852.", 1992, "field.year-after-authors"],
  ["T. Berners-Lee, R. Fielding, and H. Frystyk. Hypertext Transfer Protocol. May 1996. RFC 1945.", 1996, "field.year-month"],
  ["A. Author and B. Author. A title. In Proc. CAV, Springer, 2000. LNCS 1855.", 2000, "field.year-after-authors"],
  ["A. Author. A title. J. Things, 12(3), 1998, pp. 1852–1860.", 1998, "field.year-any"],
  ["A. Author. A title. In Proc. CAV (Springer, 2000), LNCS 1855", 2000, "field.year-any"],
  ["A. Author. A title. Univ. of Somewhere, 1987, Report 2090", 1987, "field.year-any"],
  ["A. Author. A title. Tech. Rep. CS-TR-1999, Univ. of Somewhere, March 3, 2001.", 2001, "field.year-month"],
  ["A. Author. A title. Univ. of Somewhere, 1987. Report 2090.", 1987, "field.year-after-authors"],
  // Nothing but the number to go by: it is still the best reading.
  ["A. Author. A title. Technical Report CS-TR-1999, Univ. of Somewhere.", 1999, "field.year-any"],
  // As before.
  ["A. Author and B. Author. A title. In Proc. POPL, pages 1–12, 2013.", 2013, "field.year-any"],
  ["R. Clausius. The Mechanical Theory of Heat. Macmillan, London, 1879.", 1879, "field.year-any"],
  ["Joseph P. Near. 2025. Efficient, Portable Things. TR 92-1852.", 2025, "field.year-after-authors"],
  ["Smith, J. A title. Mech. 46, 377–380 (1979).", 1979, "field.year-paren"],
  ["A. Author. A title, 1979-1980.", 1980, "field.year-any"],
];

for (const [printed, year, rule] of cases) {
  test(`${year} from ${JSON.stringify(printed)}`, () => {
    const entry = parseEntry(printed);
    assert.equal(entry.year, year);
    assert.ok(entry.rules.includes(rule), `${rule} in ${entry.rules.join(", ")}`);
  });
}
