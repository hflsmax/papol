import { railFold } from './railFold.js';

// Whether the Lounge's Friends are folded to their heading on a phone,
// where they stand over the news and push it down (railFold.js).
const fold = railFold('papol.loungeFriendsOpen');

export const friendsFolded = fold.folded;
export const rememberFriendsFolded = fold.remember;
