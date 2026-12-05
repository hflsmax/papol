import { railFold } from './railFold.js';

// Whether the nook's Projects are folded to their heading on a phone,
// where they stand over the papers and push them down (railFold.js).
const fold = railFold('papol.nookProjectsOpen');

export const projectsFolded = fold.folded;
export const rememberProjectsFolded = fold.remember;
