// A bibliography entry's authors and title, where a year followed by a
// full stop stands late in the entry and something is printed after it.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `papol-entry-authors-${process.pid}.mjs`);
await esbuild.build({ entryPoints: [path.join(here, "../src/rules/bibliography.ts")], outfile: out, bundle: true, platform: "node", format: "esm", logLevel: "error" });
const { parseEntry } = await import(pathToFileURL(out).href);

const cases = [
  // The entry this was fixed for (JFlow's [Car91]): its note was the title, and its title among four "authors".
  ["Luca Cardelli. Typeful programming. In E. J. Neuhold and M. Paul, editors, Formal Description of Programming Concepts. Springer-Verlag, 1991. An earlier version appeared as DEC Systems Research Center Research Report #45, February 1989.",
    "Typeful programming", ["Luca Cardelli"], 1991],
  ["Nils Anders Danielsson. Logical properties of a modality for erasure. Technical report, University of Gothenburg, 2020. URL: https://www.cse.chalmers.se/~nad/publications/danielsson-erased.pdf.",
    "Logical properties of a modality for erasure", ["Nils Anders Danielsson"], 2020],
  ["Chris Heunen, Ohad Kammar, Sam Staton, and Hongseok Yang. A convenient category for higher-order probability theory. In 2017 32nd Annual ACM/IEEE Symposium on Logic in Computer Science (LICS), pages 1–12. IEEE, 2017.",
    "A convenient category for higher-order probability theory", ["Chris Heunen", "Ohad Kammar", "Sam Staton", "Hongseok Yang"], 2017],
  // A title in capitals, told by the "In" after it.
  ["A. Author. Typeful Programming. In Formal Description of Programming Concepts. Springer, 1991. Also a report.", "Typeful Programming", ["A. Author"], 1991],
  // The year does end the authors, whatever stops their names carry.
  ["Mako Bates, Shun Kashiwa, and Joseph P. Near. 2025. Efficient, Portable, Census-Polymorphic Choreographic Programming. CoRR.",
    "Efficient, Portable, Census-Polymorphic Choreographic Programming", ["Mako Bates", "Shun Kashiwa", "Joseph P. Near"], 2025],
  ["Johannes T.B. Overvelde, James C. Weaver, Chuck Hoberman, and Katia Bertoldi. 2017. Rational design of reconfigurable prismatic architected materials. Nature 541, 7637 (2017), 347-352.",
    "Rational design of reconfigurable prismatic architected materials", ["Johannes T.B. Overvelde", "James C. Weaver", "Chuck Hoberman", "Katia Bertoldi"], 2017],
  ["Sathvik Divi, Xiaotian Ma, Ryan St. Pierre, and Sarah Bergbreiter. 2020. Latch-Based Control of Energy Output in Spring Actuated Systems. Journal of The Royal Society Interface 17.",
    "Latch-Based Control of Energy Output in Spring Actuated Systems", ["Sathvik Divi", "Xiaotian Ma", "Ryan St. Pierre", "Sarah Bergbreiter"], 2020],
  ["Md. Farhan Tasnim Oshim and Tauhidur Rahman. 2020. MechanoBeat: Monitoring Interactions with Everyday Objects. In Proceedings of UIST.",
    "MechanoBeat: Monitoring Interactions with Everyday Objects", ["Md. Farhan Tasnim Oshim", "Tauhidur Rahman"], 2020],
  // Reported from Project Everest's list: eight authors of a five-word title are most of the entry, and it was titled "2017".
  ["Danel Ahman, Cătălin Hriţcu, Kenji Maillard, Guido Martínez, Gordon Plotkin, Jonathan Protzenko, Aseem Rastogi, and Nikhil Swamy. 2017. Dijkstra monads for free. ACM SIGPLAN Notices 52, 1 (January 2017), 515–529.",
    "Dijkstra monads for free", ["Danel Ahman", "Cătălin Hriţcu", "Kenji Maillard", "Guido Martínez", "Gordon Plotkin", "Jonathan Protzenko", "Aseem Rastogi", "Nikhil Swamy"], 2017],
  ["Sathvik Divi, Xiaotian Ma, Ryan St. Pierre, Sarah Bergbreiter, Mako Bates, Shun Kashiwa, and Joseph P. Near. 2020. Latch control. Interface 17.",
    "Latch control", ["Sathvik Divi", "Xiaotian Ma", "Ryan St. Pierre", "Sarah Bergbreiter", "Mako Bates", "Shun Kashiwa", "Joseph P. Near"], 2020],
  ["Chen J, Miao X, Ma H, et al. (2024) Intelligent mechanical metamaterials. Advanced Materials.", "Intelligent mechanical metamaterials", ["Chen J", "Miao X", "Ma H"], 2024],
  // A year as its own sentence late in an entry does not end its names: the title is the quoted one, not the address after the date.
  ["W. Shen, M. Zhou, Y. Chen, X. Wei, J. Luo, H. Pu, and W. Jia, “Image Quality Assessment: Investigating Causal Perceptual Effects with Abductive Counterfactual Inference,” arXiv:2412.16939 [cs.CV], Dec. 2024. doi: 10.48550/arXiv.2412.16939.",
    "Image Quality Assessment: Investigating Causal Perceptual Effects with Abductive Counterfactual Inference", ["W. Shen", "M. Zhou", "Y. Chen", "X. Wei", "J. Luo", "H. Pu", "W. Jia"], 2024],
  // The year stands bare between the names and the title (Journal of Fluid Mechanics).
  ["Mitchell, N. P. 2018 Geometric control of fracture and topological metamaterials. PhD thesis, The University of Chicago.",
    "Geometric control of fracture and topological metamaterials", ["N. P. Mitchell"], 2018],
  // What no rule reads a title out of has none, and is shown as printed: not its year, pages or address.
  ["Z/Yen. 2007–17. Z/Yen Global Financial Centre Index. http://www.zyen.com.", null, ["Z/Yen"], 2007],
  ["Ministry of Finance. 2017. http://english.gov.cn/state_council/2014/09/09/content_281474986284115.htm, accessed 9 February 2018.", null, ["Ministry of Finance"], 2017],
];

for (const [printed, title, authors, year] of cases) {
  test(`${authors[0]}, ${JSON.stringify(title)}`, () => {
    const entry = parseEntry(printed);
    assert.equal(entry.title, title);
    assert.deepEqual(entry.authors, authors);
    assert.equal(entry.year, year);
  });
}
