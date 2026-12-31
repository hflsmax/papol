import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { HINTS_IN_STORAGE } from '../../../scripts/fixtures/hintsInStorage.mjs';

// The pages inside a project (the desk and its tabs, a dig), as the real app
// renders them at their real addresses, over a pretend server: a Vite
// server for the frontend that answers `/api/…` itself with one made-up
// project, and signs the tab in as one of its members before the app
// loads. No account or Worker is needed. `?shell=desktop` shows the Mac
// shell around the same pages. project-shots.mjs photographs them.

export const ME = 'a1b2c3d4-0000-4000-8000-000000000001';
const ANA = 'a1b2c3d4-0000-4000-8000-000000000002';
const BEN = 'a1b2c3d4-0000-4000-8000-000000000003';
const MIA = 'a1b2c3d4-0000-4000-8000-000000000004';
export const PROJECT = 'b1b2c3d4-0000-4000-8000-000000000010';
const BOARD_PLAN = 'c1b2c3d4-0000-4000-8000-000000000020';
const BOARD_MAP = 'c1b2c3d4-0000-4000-8000-000000000021';
const BOARD_BUDGET = 'c1b2c3d4-0000-4000-8000-000000000022';
const CARD_SPARSE = 'd1b2c3d4-0000-4000-8000-000000000030';
export const DIG_PAPER = 'e1b2c3d4-0000-4000-8000-000000000040';
const DIG_CARD = 'e1b2c3d4-0000-4000-8000-000000000041';
const DIG_SURVEY = 'e1b2c3d4-0000-4000-8000-000000000044';
const DIG_PAPER_MIA = 'e1b2c3d4-0000-4000-8000-000000000049';
const DIG_PAPER_BEN = 'e1b2c3d4-0000-4000-8000-000000000045';

const user = (uuid, display_name, affiliation) => ({ uuid, display_name, affiliation, avatar_path: null, email: null });
const me = user(ME, 'Dana Okafor', 'Leiden Observatory');
const ana = user(ANA, 'Ana Reyes', 'ESO');
const ben = user(BEN, 'Ben Hall', 'Leiden Observatory');
const mia = user(MIA, 'Mia Tanaka', 'Subaru Telescope');
const LEO = 'a1b2c3d4-0000-4000-8000-000000000009';
const leo = user(LEO, 'Leo Marsh', 'Durham University');
// People in Papol who are not in the project, for a keeper to invite.
const outsiders = [
  user('a1b2c3d4-0000-4000-8000-000000000005', 'Marta Lindqvist', 'Stockholm University'),
  user('a1b2c3d4-0000-4000-8000-000000000006', 'Mark Osei', null),
];

const digest = (n) => n.toString(16).padStart(2, '0').repeat(32);
export const P_ERROR = digest(0xa1);
export const P_SURVEY = digest(0xa2);
export const P_LEARN = digest(0xa3);
export const P_PYRAMID = digest(0xa4);
export const P_VIBES = digest(0xa5);

const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const daysAgo = (d) => hoursAgo(d * 24);

const papers = [
  {
    sha256: P_LEARN, title: 'Learning wavefront control from few examples', authors: "[\"R. Gomez\", \"T. Lindqvist\", \"P. Ferreira\"]",
    journal: 'Nature Photonics', year: 2025, doi: null, added_by: ben, added_at: hoursAgo(5), is_new: true, in_my_nook: false,
    users: [{ user: ben, thought: 'Worth trying on the bench this month.', fondness: 5 }],
    board_uuids: [BOARD_PLAN],
  },
  {
    sha256: P_ERROR, title: 'Error dynamics in adaptive optics loops', authors: "[\"L. Chen\", \"M. Patel\"]",
    journal: 'Optics Letters', year: 2024, doi: '10.1364/OL.512345', added_by: me, added_at: daysAgo(3), is_new: false, in_my_nook: true,
    users: [
      { user: ana, thought: 'Section 3 is where our model breaks.', fondness: 4 },
      { user: me, thought: 'The clearest account of why the loop lags.', fondness: 5 },
      { user: ben, thought: null, fondness: 3 },
    ],
    board_uuids: [BOARD_PLAN, BOARD_MAP],
  },
  {
    sha256: P_SURVEY, title: 'A survey of predictive control for telescopes', authors: "[\"S. Olsen\"]",
    journal: 'Annual Review of Astronomy and Astrophysics', year: 2023, doi: '10.1146/annurev-astro-052622-031943', added_by: ana, added_at: daysAgo(6), is_new: false, in_my_nook: true,
    users: [{ user: ana, thought: 'Skim §4 and §7; the rest is history.', fondness: 3 }, { user: ben, thought: null, fondness: 4 }, { user: me, thought: null }],
    board_uuids: [BOARD_MAP],
  },
  {
    sha256: P_PYRAMID, title: 'Pyramid wavefront sensing under strong scintillation', authors: "[\"K. Nakamura\", \"J. Vidal\", \"A. Rossi\", \"H. Berger\"]",
    journal: 'Journal of Astronomical Telescopes, Instruments, and Systems', year: 2022, doi: null, added_by: ana, added_at: daysAgo(9), is_new: false, in_my_nook: false,
    users: [{ user: ana, thought: null, fondness: 2 }],
    board_uuids: [],
  },
  {
    sha256: P_VIBES, title: 'Vibration rejection with learned disturbance models', authors: "[\"F. Moreau\", \"D. Okafor\"]",
    journal: null, year: 2026, doi: null, added_by: mia, added_at: hoursAgo(26), is_new: true, in_my_nook: true,
    users: [{ user: mia, thought: 'Our own preprint, for the record.', fondness: 4 }, { user: me, thought: null }],
    board_uuids: [],
  },
];

// Papers in the member's nook that the project does not hold yet, for
// Add papers to offer; and the PDF a picture drops on the page.
const NOOK_ONLY = [
  { sha256: digest(0xc1), title: 'Wavefront reconstruction with neural networks on Shack-Hartmann data', authors: '["Y. Zhang", "R. Gomez"]', journal: 'Optics Express', year: 2024, added_at: daysAgo(14) },
  { sha256: digest(0xc2), title: 'Kalman filtering for tip-tilt control at the VLT', authors: '["C. Petit", "J.-M. Conan", "C. Kulcsár"]', journal: 'JOSA A', year: 2021, added_at: daysAgo(25) },
  { sha256: digest(0xc3), title: 'Reinforcement learning for adaptive optics control', authors: '["J. Nousiainen", "C. Rajani", "M. Kasper"]', journal: 'Optics Express', year: 2022, added_at: daysAgo(31) },
  { sha256: digest(0xc4), title: 'Telescope vibrations: sources, measurement and mitigation', authors: '["M. Kasper"]', journal: 'SPIE', year: 2019, added_at: daysAgo(48) },
].map((p) => ({ ...p, doi: null, users: [{ user: me, thought: null }] }));
const DROPPED = { sha256: 'f'.repeat(64), title: 'Attention Is All You Need', authors: '["Ashish Vaswani","Noam Shazeer","Niki Parmar"]', journal: 'NeurIPS', year: 2017, doi: '10.48550/arXiv.1706.03762', users: [] };

// Each board as the project lists it, latest first: known by its
// description and who last put something there.
const latest = (text, kind, by, at) => ({ text, kind, added_by: by, added_at: at });
const boards = [
  {
    uuid: BOARD_MAP, name: 'Attention variants map', description: 'Compare the controller families worth taking to the bench.', owner: ana, item_count: 5, created_at: daysAgo(6), updated_at: hoursAgo(1), is_new: true,
    latest_card: latest('Linear attention loses the long-range term we need for tip-tilt; keep the sparse variant for now.', 'comment', ana, hoursAgo(1)),
  },
  {
    uuid: BOARD_PLAN, name: 'Bench plan', description: 'Turn the strongest candidates into a repeatable experiment.', owner: me, item_count: 12, created_at: daysAgo(9), updated_at: hoursAgo(2),
    latest_card: latest('Measure the loop delay before tuning the integrator gain', 'comment', me, hoursAgo(2)),
  },
  {
    uuid: BOARD_BUDGET, name: 'Error budget', description: 'Account for the limits that decide whether prediction helps.', owner: ben, item_count: 7, created_at: daysAgo(12), updated_at: daysAgo(3),
    latest_card: latest('The servo-lag term dominates above 40 Hz; fitting error is flat across every run we have.', 'excerpt', ben, daysAgo(3)),
  },
];

// Two lines of page 5 painted in one sweep, as "Dig selected text" paints
// them: each stroke begins and ends half a nib (a sixth of its thickness)
// inside the words, and the nib covers the rest.
const INK_SHOWS = {
  page: 5, x: 0.17, y: 0.649, w: 0.66, h: 0.0305,
  ink: [
    { points: [[0.179, 0.658], [0.821, 0.658]], color: '#e0b84a', width: 0.018, opacity: 0.45, shape: 'flat' },
    { points: [[0.179, 0.6705], [0.597, 0.6705]], color: '#e0b84a', width: 0.018, opacity: 0.45, shape: 'flat' },
  ],
};
const subject = {
  paperError: { key: `paper:${P_ERROR}`, kind: 'paper', paper_sha256: P_ERROR, label: 'Error dynamics in adaptive optics loops' },
  paperSurvey: { key: `paper:${P_SURVEY}`, kind: 'paper', paper_sha256: P_SURVEY, label: 'A survey of predictive control for telescopes' },
  // Digs made inside the error-dynamics paper: on an anchor, on ink, on a clip.
  anchorDelay: { key: 'annotation:a9000000-0000-4000-8000-000000000001', kind: 'annotation', annotation_uuid: 'a9000000-0000-4000-8000-000000000001', paper_sha256: P_ERROR, paper_title: 'Error dynamics in adaptive optics loops', annotation_kind: 'anchor', page: 3, down: 0.42, by: 'Ben Hall', label: 'On page 3' },
  inkBudget: { key: 'annotation:a9000000-0000-4000-8000-000000000002', kind: 'annotation', annotation_uuid: 'a9000000-0000-4000-8000-000000000002', paper_sha256: P_ERROR, paper_title: 'Error dynamics in adaptive optics loops', annotation_kind: 'ink', page: 5, down: 0.3, shows: INK_SHOWS, by: 'Ana Reyes', label: 'On page 5' },
  clipFigure: { key: 'annotation:a9000000-0000-4000-8000-000000000003', kind: 'annotation', annotation_uuid: 'a9000000-0000-4000-8000-000000000003', paper_sha256: P_ERROR, paper_title: 'Error dynamics in adaptive optics loops', annotation_kind: 'clip', page: 8, down: 0.2, shows: { page: 8, x: 0.17, y: 0.075, w: 0.66, h: 0.236 }, by: 'Dana Okafor', label: 'On page 8' },
  card: { key: `card:${CARD_SPARSE}`, kind: 'card', board_item_uuid: CARD_SPARSE, board_uuid: BOARD_PLAN, board_name: 'Bench plan', card_kind: 'comment', label: 'Sparse attention at long context' },
};

const post = (uuid, u, body, at, mine = false) => ({ uuid, user: u, body, created_at: at, edited_at: null, is_mine: mine });
// An emoji set on something said: who set it, by name, and whether the member did.
const reaction = (emoji, who, mine = false) => ({ emoji, count: who.length, mine, who });
// The emoji set on the project's digs and their posts, by uuid; set afresh at sign-in.
const digReactionState = () => new Map([
  ['f0000000-0000-4000-8000-000000000001', [reaction('👀', ['Ben Hall', 'Dana Okafor'], true)]],
  ['f0000000-0000-4000-8000-000000000002', [reaction('👍', ['Ana Ruiz']), reaction('💡', ['Ana Ruiz', 'Mia Tanaka'])]],
]);
let digReactionsNow = digReactionState();
const reactionsAt = (uuid) => digReactionsNow.get(uuid) ?? [];
const errorPosts = [
  post('f0000000-0000-4000-8000-000000000001', ana, `I think Section 3 is where our model breaks, and it matters for the bench plan.

The authors assume the wavefront sensor delay is **fixed at one frame**. On our setup it isn't: the camera readout drifts between 0.8 and 1.3 frames depending on the exposure, and their error budget (eq. 12) grows fast with delay.

Two things follow:

1. Their headline 40% gain is an upper bound for us, not an estimate.
2. If we measure the delay first, we can say how much of the gain we should expect before we spend a week on the controller.

Dana, does that match what you saw in March?`, daysAgo(2)),
  post('f0000000-0000-4000-8000-000000000002', me, `It does. March runs showed the same drift, and I never wrote it down properly, which is on me.

I'd go further: their simulation uses a frozen-flow turbulence model, so the *prediction* half of the controller gets an easier job than it would on sky. Figure 6 is the only place they test anything else, and the gain there drops to about 15%.

I added "Measure the loop delay" to the Bench plan board. Let's do that before anything else.`, hoursAgo(30), true),
  post('f0000000-0000-4000-8000-000000000003', ben, 'Agreed on measuring first. I can run the delay sweep on Thursday if someone books the bench.', hoursAgo(3)),
];

const digs = [
  { uuid: 'd9000000-0000-4000-8000-000000000001', owner: ben, is_mine: false, text: 'This is the assumption our bench breaks. Everything in section 4 leans on it.', subject: subject.anchorDelay, post_count: 1, unread: 1, is_new: true, voices: [ben, ana], updated_at: hoursAgo(5), created_at: daysAgo(1), last_post: { user: ana, excerpt: 'Worth a line in the bench plan: measure it before we tune anything.', created_at: hoursAgo(5) } },
  { uuid: 'd9000000-0000-4000-8000-000000000002', owner: ana, is_mine: false, text: 'Eq. 12 grows with the square of the delay, so 1.3 frames is not a small miss.', subject: subject.inkBudget, post_count: 0, unread: 0, is_new: false, voices: [ana], updated_at: daysAgo(1), created_at: daysAgo(1), last_post: { user: ana, excerpt: 'Eq. 12 grows with the square of the delay, so 1.3 frames is not a small miss.', created_at: daysAgo(1) } },
  { uuid: 'd9000000-0000-4000-8000-000000000003', owner: me, is_mine: true, text: 'Figure 6 is the only on-sky test. Keep this one for the write-up.', subject: subject.clipFigure, post_count: 0, unread: 0, is_new: false, voices: [me], updated_at: daysAgo(2), created_at: daysAgo(2), last_post: { user: me, excerpt: 'Figure 6 is the only on-sky test. Keep this one for the write-up.', created_at: daysAgo(2) } },
  { uuid: DIG_PAPER, owner: ana, is_mine: false, text: errorPosts[0].body, subject: subject.paperError, post_count: 2, unread: 1, is_new: true, voices: [ana, me, ben], updated_at: hoursAgo(3), created_at: daysAgo(2), last_post: { user: ben, excerpt: errorPosts[2].body, created_at: hoursAgo(3) } },
  { uuid: DIG_PAPER_BEN, owner: ben, is_mine: false, text: 'The appendix has the raw delay traces; worth plotting against ours.', subject: subject.paperError, post_count: 0, unread: 0, is_new: false, voices: [ben], updated_at: daysAgo(1), created_at: daysAgo(1), last_post: { user: ben, excerpt: 'The appendix has the raw delay traces; worth plotting against ours.', created_at: daysAgo(1) } },
  { uuid: DIG_CARD, owner: me, is_mine: true, text: 'Their few-shot result is why this card goes first.', subject: subject.card, post_count: 3, unread: 0, is_new: false, voices: [me, ben], updated_at: hoursAgo(20), created_at: daysAgo(2), last_post: { user: ben, excerpt: 'Before we try this, what does "few-shot" mean on our bench? Their examples are 200 open-loop frames, which we can record in an afternoon.', created_at: hoursAgo(20) } },
  { uuid: DIG_PAPER_MIA, owner: mia, is_mine: false, text: 'Their turbulence model is the wrong one for our site.', subject: subject.paperError, post_count: 0, unread: 0, is_new: false, voices: [mia], updated_at: daysAgo(2), created_at: daysAgo(2), last_post: { user: mia, excerpt: 'Their turbulence model is the wrong one for our site.', created_at: daysAgo(2) } },
  { uuid: DIG_SURVEY, owner: me, is_mine: true, text: 'The best map of the field so far; the taxonomy in section 2 is worth keeping.', subject: subject.paperSurvey, post_count: 4, unread: 0, is_new: false, voices: [me, ana, ben], updated_at: daysAgo(5), created_at: daysAgo(6), last_post: { user: me, excerpt: 'Dug into Sparse attention at long context', created_at: daysAgo(5) } },
];

// How far each one's news goes, as the service says it.
for (const p of papers) p.news_through = p.added_at;
for (const b of boards) b.news_through = b.updated_at;
for (const d of digs) d.news_through = d.last_post?.created_at ?? d.created_at;

// The member's personal digs, outside any project: theirs alone, on the
// papers in their nook. One on the survey; none on the others.
const PERSONAL_DIG = 'e1b2c3d4-0000-4000-8000-000000000050';
const personal = [
  { uuid: PERSONAL_DIG, subject: subject.paperSurvey, text: 'Read section 2 before the group meets: its taxonomy is the one we should use.\n\nThe table on page 14 compares every controller on the same bench; worth copying for the thesis. #thesis', created_at: daysAgo(4) },
];
// The member's own digs at places in the survey: on two of their anchors.
const markSubject = (n, page, down) => ({ key: `annotation:a9000000-0000-4000-8000-00000000001${n}`, kind: 'annotation', annotation_uuid: `a9000000-0000-4000-8000-00000000001${n}`, paper_sha256: P_SURVEY, paper_title: 'A survey of predictive control for telescopes', annotation_kind: 'anchor', page, down, user_uuid: ME, by: 'Dana Okafor', label: `On page ${page}` });
const personalMarks = [
  { uuid: 'e1b2c3d4-0000-4000-8000-000000000071', subject: markSubject(1, 6, 0.3), text: 'This is where the loop delay enters the model. Check it against our bench: we measured 1.3 frames, not one. #loop-delay #todo', created_at: hoursAgo(5) },
  { uuid: 'e1b2c3d4-0000-4000-8000-000000000072', subject: markSubject(2, 6, 0.7), text: 'The predictor here assumes #frozen-flow. Does it hold at our wind speeds? #question', created_at: hoursAgo(4) },
  // And on what they clipped and painted there: a figure, and two lines.
  { uuid: 'e1b2c3d4-0000-4000-8000-000000000073', subject: { ...markSubject(3, 8, 0.2), annotation_kind: 'clip', shows: { page: 8, x: 0.17, y: 0.075, w: 0.66, h: 0.236 } }, text: 'The table to rebuild with our own telemetry.', created_at: hoursAgo(3) },
  { uuid: 'e1b2c3d4-0000-4000-8000-000000000074', subject: { ...markSubject(4, 5, 0.65), annotation_kind: 'ink', shows: INK_SHOWS }, text: 'Applied to each position separately: so is our predictor.', created_at: hoursAgo(2) },
];
personal.push(...personalMarks);
// Every dig the member wrote, as the Digs place lists them: the personal
// ones above, more on marks in other papers, and theirs on a card in the
// project. Some carry tags ("#word" in their words), some none.
const elsewhere = (n, sha, title, page, text, at) => ({ uuid: `e1b2c3d4-0000-4000-8000-0000000000${n}`, subject: { key: `annotation:a9000000-0000-4000-8000-0000000000${n}`, kind: 'annotation', annotation_uuid: `a9000000-0000-4000-8000-0000000000${n}`, paper_sha256: sha, paper_title: title, annotation_kind: 'anchor', page, down: 0.4, user_uuid: ME, by: 'Dana Okafor', label: `On page ${page}` }, text, created_at: at });
const myDigs = () => [
  ...personal,
  elsewhere(81, P_ERROR, 'Error dynamics in adaptive optics loops', 3, 'Their #loop-delay is half ours; section 4 needs rerunning with 1.3 frames before we tune anything.', daysAgo(1)),
  elsewhere(82, P_ERROR, 'Error dynamics in adaptive optics loops', 8, 'Figure 6 is the only on-sky test. Keep this one for the write-up. #thesis', daysAgo(2)),
  { uuid: DIG_CARD, subject: subject.card, text: 'Their few-shot result is why this card goes first. #question', created_at: daysAgo(2), project: { uuid: PROJECT, name: 'Adaptive optics control' } },
  elsewhere(83, P_VIBES, 'Vibration rejection with learned disturbance models', 11, 'The disturbance model is fitted once per night. With a drifting #loop-delay that cannot be right; ask Farid how often they refit. #todo', daysAgo(6)),
  elsewhere(84, P_PYRAMID, 'Pyramid wavefront sensing under strong scintillation', 2, 'Their gain calibration is the cleanest I have seen; nothing to chase here.', daysAgo(9)),
  elsewhere(85, P_LEARN, 'Learning wavefront control from few examples', 5, 'Reward shaping is doing most of the work in figure 4. #todo check against our integrator baseline.', daysAgo(12)),
].map((d) => ({ uuid: d.uuid, text: d.text, created_at: d.created_at, edited_at: null, subject: d.subject, project: d.project ?? null }))
  .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
// Its writer posts in it from the start; what was posted, and what its own
// words carry, are kept for the visit (postedNow; `files` on the dig).
const personalOf = (d) => ({ uuid: d.uuid, created_at: d.created_at, updated_at: d.created_at, edited_at: d.edited_at ?? null, project: null, subject: d.subject, owner: me, is_mine: true, text: d.text, can_moderate: false, can_post: true, mentionable: [], files: d.files ?? [], posts: postedNow.get(d.uuid) ?? [] });

// The keeper's choice for the project: whether it shows fondness.
export const projectChoice = { fondness: true, private: false, longAbout: false, reader: false };
// What the project is about, and the same said at length.
const ABOUT = 'How a closed loop can learn the turbulence it corrects, and where learned control beats a tuned integrator on a real bench.';
const ABOUT_LONG = `${ABOUT} We read the controllers worth building, keep the error budgets that decide between them, and plan the nights on the bench where the strongest candidates are tried against the integrator we run today.`;

// Whether the member has just joined the project by its invitation link,
// and is still to be asked their preferences.
const joined = { asks: false };
// And whether a picture opens the project on someone let in without a card.
export const joinedAsks = { yes: false };

const PROJECT_NAME = 'Adaptive optics control';
const project = {
  get asks_preferences() { return joined.asks; },
  uuid: PROJECT, name: PROJECT_NAME, created_at: daysAgo(20), color: '#c0623f',
  get description() { return projectChoice.longAbout ? ABOUT_LONG : ABOUT; },
  get shows_fondness() { return projectChoice.fondness; },
  get is_private() { return projectChoice.private; },
  members: [
    { user: me, is_keeper: true, joined_at: daysAgo(20) },
    { user: ana, is_keeper: false, joined_at: daysAgo(19) },
    { user: ben, is_keeper: false, joined_at: daysAgo(12) },
    { user: mia, is_keeper: false, joined_at: daysAgo(2) },
  ],
  is_member: true, get is_keeper() { return !projectChoice.reader; }, invite_code: 'Ab3dE5gH7j',
  // Someone who pressed Ask to join, waiting for the keeper's answer.
  asks: [{ user: leo, asked_at: hoursAgo(1) }],
  // Someone the keeper invited by name, who has not answered yet.
  invitations: [{ user: outsiders[1], invited_at: daysAgo(1) }],
  boards, digs,
  // Nobody's fondness is said while the keeper has it off.
  // The member's own fondness is on each paper they keep, and what they
  // say of one while the page is open is said among the members' too.
  get papers() {
    return papers.map((p) => {
      const said = fondnessNow.has(p.sha256) ? fondnessNow.get(p.sha256) : fondnessTaken.has(p.sha256) ? null : p.users.find((u) => u.user.uuid === ME)?.fondness ?? null;
      const users = p.users.map((u) => (u.user.uuid === ME ? { ...u, fondness: said } : u));
      return { ...p, fondness: p.in_my_nook ? said : null, users: projectChoice.fondness ? users : users.map((u) => ({ ...u, fondness: null })), file_path: `papers/${p.sha256}.pdf` };
    });
  },
};

// The project's lounge: its threads as rows, the first of them news.
Object.defineProperty(project, 'threads', { enumerable: true, get: () => projectThreadsNow.map((thread, at) => ({ ...threadRow(thread, at === 0 && !thread.is_mine && !threadsSeen.has(thread.uuid)), news_through: thread.replies.at(-1)?.created_at ?? thread.created_at })) });

// The project's threads whose news the member has read.
const threadsSeen = new Set();
// As the member's lists show it: named as it is now, and counting what is
// still new in it, so a list read again after a rename or a read says so.
const summary = {
  uuid: PROJECT, created_at: project.created_at, members: project.members, is_member: true, is_keeper: true, color: '#c0623f',
  get name() { return project.name; },
  get description() { return project.description; },
  get new_count() { return [...papers, ...boards, ...digs, ...project.threads].filter((x) => x.is_new).length; },
  get shows_in_lounge() { return Boolean(project.shows_in_lounge); },
  get shows_in_nook() { return listedInNook.yes || Boolean(project.shows_in_nook); },
  shows_lounge: true,
};
const other = { uuid: 'b1b2c3d4-0000-4000-8000-000000000011', name: 'Reading group', color: '#8463b8', created_at: daysAgo(60), members: [{ user: me, is_keeper: false, joined_at: daysAgo(60) }, { user: mia, is_keeper: true, joined_at: daysAgo(60) }], is_member: true, is_keeper: false, new_count: 0, shows_in_lounge: false, shows_lounge: true };
// A project the member is not in, as the Projects page lists it.
// One I am not in: its name and who is in it are on show, and its keeper
// is whom an ask to join goes to.
const closed = { uuid: 'b1b2c3d4-0000-4000-8000-000000000012', name: 'Wavefront sensing', description: 'Pyramid and Shack-Hartmann sensors compared under strong scintillation.', created_at: daysAgo(40), members: [{ user: mia, is_keeper: true, joined_at: daysAgo(40) }, { user: ana, is_keeper: false, joined_at: daysAgo(11) }, { user: leo, is_keeper: false, joined_at: daysAgo(9) }], is_member: false, is_keeper: false, new_count: 0, asked: false };
// A project its keeper invited the member to, waiting for their answer:
// in their nook's rail, their inbox, the Projects page and at its door.
export const INVITED = 'b1b2c3d4-0000-4000-8000-000000000013';
const invitedTo = { uuid: INVITED, name: 'Telescope scheduling', created_at: daysAgo(8), members: [{ user: leo, is_keeper: true, joined_at: daysAgo(8) }, { user: ben, is_keeper: false, joined_at: daysAgo(6) }], is_member: false, is_keeper: false, new_count: 0, asked: false, invited: true };
// What the member answered in the pictures: 'accept' or 'decline'.
let invitationAnswer = null;
const invitationWaits = () => !invitationAnswer;
const invitedNow = () => ({ ...invitedTo, invited: invitationWaits(), is_member: invitationAnswer === 'accept', members: invitationAnswer === 'accept' ? [...invitedTo.members, { user: me, is_keeper: false, joined_at: new Date().toISOString() }] : invitedTo.members });
// The code of the invitation link to it.
export const INVITE = 'Wf7sN2kQ9x';

// What the member posted in the project's digs in the pictures, by dig: kept for the visit.
const postedNow = new Map();
// Whom words sent in the pictures name, of those asked for.
const namedIn = (words, uuids = []) => [ana, ben, mia].filter((u) => uuids.includes(u.uuid) && String(words ?? '').includes(`@${u.display_name}`)).map((u) => ({ uuid: u.uuid, name: u.display_name }));
// A post as the pictures send it: words, what it carries and whom it names.
const postSent = (uuid, sent) => ({
  ...post(uuid, me, sent.body, hoursAgo(0), true), mentions: namedIn(sent.body, sent.mentions),
  files: (sent.files ?? []).map((f, at) => ({ uuid: `f2b2c3d4-0000-4000-8000-0000000001${20 + at}`, name: f.name, mime: f.mime, size: f.size, is_picture: /^image\//.test(f.mime ?? ''), is_video: /^video\//.test(f.mime ?? ''), url: /^video\//.test(f.mime ?? '') ? VIDEO_CLIP : CLIP })),
});
const digOf = (uuid) => {
  const d = digs.find((x) => x.uuid === uuid);
  if (!d) return null;
  const posts = [...(uuid === DIG_PAPER ? errorPosts.slice(1)
    : d.post_count ? [post(`f1000000-0000-4000-8000-${uuid.slice(-12)}`, d.last_post.user, d.last_post.excerpt, d.last_post.created_at, d.last_post.user.uuid === ME)] : []), ...(postedNow.get(uuid) ?? [])];
  return { mentionable: [ana, ben, mia], uuid, created_at: d.created_at, updated_at: d.updated_at, edited_at: null, project: { uuid: PROJECT, name: project.name }, subject: d.subject, owner: d.owner, is_mine: d.is_mine, text: d.text, can_moderate: true, reactions: reactionsAt(uuid === DIG_PAPER ? errorPosts[0].uuid : uuid), posts: posts.map((p) => ({ ...p, reactions: reactionsAt(p.uuid) })) };
};

// A paper as a nook lists it: the members' takes are the
// users shown against it, and a nook's own copy sits on its one shelf.
const SHELF = { uuid: 'ab000000-0000-4000-8000-000000000001', name: 'Reading', color: '#7ba26c', is_public: true, is_default: true, position: 0, paper_count: 3, board_count: 0 };
const TAGS = ['control', 'wavefront', 'to cite'].map((name, i) => ({ uuid: `ae000000-0000-4000-8000-00000000000${i + 1}`, name }));
const DRAWER = { uuid: 'ab000000-0000-4000-8000-000000000002', name: 'Drafts', color: '#b07a4f', is_public: false, is_default: false, position: 1, paper_count: 0, board_count: 1 };
// The member's own boards, outside any project.
const nookBoard = (n, name, count, shelf, at) => ({ uuid: `ad000000-0000-4000-8000-00000000000${n}`, name, description: null, item_count: count, shelf_uuid: shelf.uuid, updated_at: at, owner: me, can_edit: true, items: [] });
// The time the member has spent on each of their papers, in the order the
// nook lists them; one they have not opened yet.
const EFFORT = [7500, 1260, 0];
const NOOK_BOARDS = [nookBoard(1, 'Thesis chapter 3 outline', 18, DRAWER, hoursAgo(5)), nookBoard(2, 'Wavefront sensors compared', 7, SHELF, daysAgo(3))];
// The papers the member has pinned to the top of their nook, by sha256. A
// picture sets them before it loads its page; a pin pressed in the page
// changes them.
export const pinnedNow = new Set();
// How fond the member is of each paper they said so of, by sha256.
export const fondnessNow = new Map();
// And the papers whose fondness they took back.
export const fondnessTaken = new Set();
// The summaries the member has written in this visit, by paper.
const summaryNow = new Map();
// Whether the member has yet to dig the paper itself: their digs at places in it stay.
export const undug = { yes: false };
// The papers the member has removed from their nook in a picture, by sha256.
export const removedNow = new Set();
// The shelf each paper the member moved in a picture now sits on, by sha256.
export const shelvedNow = new Map();
// Whether the project already holds the PDF the pictures drop
// (attention.pdf, under the digest of its own bytes).
export const holdsDropped = { yes: false };
const DROPPED_BYTES_SHA = createHash('sha256').update(readFileSync(new URL('./attention.pdf', import.meta.url))).digest('hex');
// Whether the member chose to have the fixture's project listed in their
// nook: its papers they do not keep, and its boards.
export const listedInNook = { yes: false };
// Whether the member is in no project yet, as the list of projects says it.
export const noProjects = { yes: false };
// Whether the member lists the project's activity in their own Lounge.
export const listedInLounge = { yes: false };
// Whether the member has nothing yet: no friends (unless `friends`), no
// projects, digs, passing papers or announcements, and a project with no
// papers in it.
export const bare = { yes: false, friends: false };
// A paper whose reading is out on a link, for the bar that says so.
export const shared = { yes: false };
// Whether the member is someone chosen to have reading aids prepared, so
// that their shelves may ask for them; and the shelves that do.
export const shelvesAsk = { yes: false, shelves: new Set() };
// The papers that have reading aids kept, in the pictures that show any.
export const aidedNow = new Set();
// How the aids of a paper asked for from its row stand (ReadGlyph.jsx):
// none until its text is sent, then being written.
export const aidsAsked = { sent: new Set() };
// Whether the Inbox has shown its lines in this visit: they are read after.
export const inboxSeen = { yes: false };

// How fond the member and their friends are of a paper, as the Lounge is told.
const roomFondness = (p) => p.users.filter((u) => u.fondness && [ME, ANA, BEN].includes(u.user.uuid)).map((u) => ({ user: u.user, fondness: u.fondness }));
const listed = (p, mine = false) => {
  const own = p.users.find((u) => u.user.uuid === ME);
  return {
    doi: p.doi, title: p.title, authors: p.authors, journal: p.journal, year: p.year, file_path: `papers/${p.sha256}.pdf`, sha256: p.sha256,
    created_at: p.added_at, summary: mine ? summaryNow.get(p.sha256) ?? null : null, thought: mine ? own?.thought ?? null : null, is_public: mine ? true : null, is_author: mine ? false : null,
    tags: [], shelf_uuid: mine ? shelvedNow.get(p.sha256) ?? SHELF.uuid : null, copy_uuid: mine ? `ac${p.sha256.slice(2, 8)}-0000-4000-8000-000000000001` : null, effort: null,
    pinned: mine && pinnedNow.has(p.sha256),
    fondness: mine ? fondnessNow.get(p.sha256) ?? null : null,
    users: p.users.map((u) => ({ user: u.user, is_author: false, thought: u.thought, summary: null, fondness: u.fondness ?? null, tags: [] })),
  };
};

// Another member's nook as a visitor sees it: only public shelves, each
// paper with the owner's own take. Ana's is the full one the pictures use.
const THEIR_SHELVES = [
  { uuid: 'ab100000-0000-4000-8000-000000000001', name: 'Reading', color: '#7ba26c', is_public: true, is_default: true, position: 0 },
  { uuid: 'ab100000-0000-4000-8000-000000000002', name: 'Wavefront sensing', color: '#4f7cb0', is_public: true, is_default: false, position: 1 },
  { uuid: 'ab100000-0000-4000-8000-000000000003', name: 'Classics', color: '#b07a4f', is_public: true, is_default: false, position: 2 },
];
const THEIR_EXTRA = [
  { sha256: digest(0xb1), title: 'Adaptive optics for astronomy', authors: '["J. M. Beckers"]', journal: 'Annual Review of Astronomy and Astrophysics', year: 1993, shelf: 2, thought: 'Still the best first read.', days: 40 },
  { sha256: digest(0xb2), title: 'Wavefront sensing with a pyramid: a tutorial', authors: '["R. Ragazzoni"]', journal: 'Journal of Modern Optics', year: 1996, shelf: 1, thought: null, days: 20, fondness: 4 },
  { sha256: digest(0xb3), title: 'Predictive control with a Kalman filter on the Keck AO system', authors: '["S. Cetre", "M. van Kooten", "R. Jensen-Clem"]', journal: 'SPIE', year: 2024, shelf: 0, thought: 'The tuning appendix is gold.', days: 2, fondness: 5 },
  { sha256: digest(0xb4), title: 'Non-common path aberrations: a review', authors: '["N. Vigan", "K. Dohlen"]', journal: 'Astronomy & Astrophysics', year: 2019, shelf: 1, thought: null, days: 12, fondness: 1 },
];
function theirNook(owner) {
  const takes = papers.filter((p) => p.users.some((u) => u.user.uuid === owner.uuid)).map((p, i) => {
    const own = p.users.find((u) => u.user.uuid === owner.uuid);
    return { ...listed(p), shelf_uuid: THEIR_SHELVES[i % 2].uuid, is_public: true, thought: own.thought, fondness: own.fondness ?? null, in_my_nook: Boolean(p.in_my_nook) };
  });
  const extra = owner.uuid === ANA ? THEIR_EXTRA.map((x) => ({
    ...listed({ ...x, added_at: daysAgo(x.days), users: [{ user: owner, thought: x.thought, fondness: x.fondness ?? null }] }),
    shelf_uuid: THEIR_SHELVES[x.shelf].uuid, is_public: true, thought: x.thought, fondness: x.fondness ?? null, in_my_nook: false,
  })) : [];
  const all = [...takes, ...extra].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const shelves = THEIR_SHELVES.slice(0, owner.uuid === ANA ? 3 : 1).map((s) => ({ ...s, paper_count: all.filter((p) => p.shelf_uuid === s.uuid).length, board_count: 0 }));
  const boards = owner.uuid === ANA ? [
    { uuid: 'ad100000-0000-4000-8000-000000000001', name: 'Sensor zoo', description: null, item_count: 12, shelf_uuid: THEIR_SHELVES[1].uuid, updated_at: daysAgo(4), owner, can_edit: false, items: [] },
    { uuid: 'ad100000-0000-4000-8000-000000000002', name: 'Thesis reading map', description: null, item_count: 31, shelf_uuid: THEIR_SHELVES[0].uuid, updated_at: daysAgo(15), owner, can_edit: false, items: [] },
  ] : [];
  return {
    // A visitor is not told their shelves, or what is on which.
    user: owner, shelves: [], tags: [], stats: { papers: all.length, displayed: all.length, notes: 0 },
    papers: all.map((p) => ({ ...p, shelf_uuid: null })), boards: boards.map((b) => ({ ...b, shelf_uuid: null })), projects: owner.uuid === ANA ? [summary, closed] : [],
  };
}

const reports = [];
const REPORT = (() => {
  const sentAt = Date.parse('2026-09-30T14:02:10Z');
  const step = (s, kind, what) => ({ at: sentAt - s * 1000, kind, what });
  return {
    uuid: 'fb000000-0000-4000-8000-000000000000',
    content: 'The rule boxes on page 7 cover the premises of T-App, so I cannot read them.',
    page: `/viewer/${P_ERROR}`,
    context: {
      app: 'viewer', runtime: 'web', window: null, version: 'd75b409', page: `/viewer/${P_ERROR}`,
      title: 'Error dynamics in adaptive optics loops', project: 'Adaptive optics control',
      viewport: '1440×900 at 2x', browser: 'Chrome 131', system: 'macOS', language: 'en-GB', online: true, sent_at: sentAt,
      trail: [
        step(412, 'open', '/'),
        step(398, 'click', 'link "Adaptive optics control" /project/' + PROJECT),
        step(390, 'open', '/project/' + PROJECT),
        step(371, 'click', 'button "Read"'),
        step(366, 'open', `/viewer/${P_ERROR}`),
        step(122, 'click', 'div.telescope'),
        step(95, 'error', 'TypeError: Cannot read properties of undefined (reading \'box\')'),
        step(40, 'click', 'button "Feedback"'),
      ],
    },
    contact: null, resolved: false, created_at: '2026-09-30T14:02:11', user: me, user_email: 'dana@example.org',
  };
})();

let deleted = false;
// Whether the member has left the fixture's project. To someone not in it
// a project is its name and who is in it, no more. Unlike the rest, this
// outlasts a page load, so the project can be opened again after leaving.
let left = false;
const leftSummary = () => {
  const members = project.members.filter((m) => m.user.uuid !== ME).map((m, i) => ({ ...m, is_keeper: i === 0 }));
  return { uuid: PROJECT, name: project.name, created_at: project.created_at, members, is_member: false, is_keeper: false, asked: false };
};

// What the pretend server says to each request the pages make.
// Friends, and the Lounge made from them. Ana and Ben are the
// member's friends; Mia has asked.
const FRIEND_DIG = 'e1b2c3d4-0000-4000-8000-000000000060';
const friendDig = {
  uuid: FRIEND_DIG, created_at: hoursAgo(7), updated_at: hoursAgo(2), edited_at: null, project: null, subject: subject.paperSurvey, owner: ana, is_mine: false,
  text: 'Section 4 undersells the pyramid sensor: the gain they quote is for a point source. I think the comparison flips for our extended guide star. #pyramid',
  can_moderate: false, can_post: true, mentionable: [ana, ben], reactions: [reaction('💡', ['Ben Hall'])],
  posts: [{ ...post('f1000000-0000-4000-8000-000000000060', ben, 'It does flip. Table 3 in the Nakamura paper has the extended case.', hoursAgo(2), false), reactions: [reaction('👍', ['Ana Ruiz', 'Dana Okafor'], true)] }],
};
// A friend's dig at a place in the survey: on lines they painted.
const FRIEND_MARK_DIG = 'e1b2c3d4-0000-4000-8000-000000000061';
const friendMarkDig = {
  uuid: FRIEND_MARK_DIG, created_at: hoursAgo(9), updated_at: hoursAgo(9), edited_at: null, project: null, owner: ana, is_mine: false,
  subject: { ...markSubject(5, 5, 0.65), annotation_kind: 'ink', shows: INK_SHOWS, user_uuid: ANA, by: 'Ana Reyes' },
  text: 'This is the part our integrator has no answer to.', can_moderate: false, posts: [],
};
const friendMarkDigListed = { uuid: FRIEND_MARK_DIG, project_uuid: null, created_at: friendMarkDig.created_at, updated_at: friendMarkDig.updated_at, owner: ana, is_mine: false, text: friendMarkDig.text, excerpt: friendMarkDig.text, subject: friendMarkDig.subject, post_count: 0, unread: 0, is_new: false, voices: [ana], last_post: null };
const friendDigListed = { uuid: FRIEND_DIG, project_uuid: null, created_at: friendDig.created_at, updated_at: friendDig.updated_at, owner: ana, is_mine: false, text: friendDig.text, excerpt: friendDig.text, subject: subject.paperSurvey, post_count: 1, unread: 0, is_new: false, voices: [ana, ben], last_post: { user: ben, excerpt: friendDig.posts[0].body, created_at: hoursAgo(2) } };
const paperOut = (p) => ({ sha256: p.sha256, title: p.title, authors: p.authors, year: p.year, journal: p.journal, file_path: `papers/${p.sha256}.pdf` });
const friendState = () => ({ friends: [{ user: ana, since: daysAgo(30) }, { user: ben, since: daysAgo(12) }], requests: [{ user: mia, asked_at: hoursAgo(4), common: [paperOut(papers[1]), paperOut(papers[2])] }], sent: [], sent_people: [] });
let friendsNow = friendState();
const suggestionState = () => [
  { user: leo, project_count: 1, projects: [{ uuid: PROJECT, name: project.name }], mutual_count: 2 },
  { user: outsiders[0], project_count: 0, projects: [], mutual_count: 2 },
  { user: outsiders[1], project_count: 0, projects: [], mutual_count: 1 },
  // More than the row holds, so the next comes up as one is asked or sent away.
  { user: user('a1b2c3d4-0000-4000-8000-00000000000a', 'Priya Raman', 'Caltech'), project_count: 0, projects: [], mutual_count: 1 },
  { user: user('a1b2c3d4-0000-4000-8000-00000000000b', 'Tomás Vega', 'ESO'), project_count: 0, projects: [], mutual_count: 0 },
];
let suggestionsNow = suggestionState();
// Threads: what Ana and the member sent to the Lounge from a paper, and
// the replies under them. A reply typed in a picture is kept, as Papol would.
// A clip as a reader cuts one from a page: a figure with its caption,
// drawn here so the pictures need no file.
// A video attached: a few seconds of a test card, beside this file.
const VIDEO_CLIP = '/scripts/fixtures/loop-response.mp4';
const CLIP = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="620" height="330" viewBox="0 0 620 330"><rect width="620" height="330" fill="#fff"/><g stroke="#222" stroke-width="1.2" fill="none"><path d="M70 30v220h500"/><path d="M70 60c80 4 120 40 170 90s110 78 330 84" stroke="#1f4e79" stroke-width="2.2"/><path d="M70 60c90 10 150 70 210 120s120 56 290 60" stroke="#b5552d" stroke-width="2.2" stroke-dasharray="7 5"/></g><g font-family="Times New Roman, serif" font-size="13" fill="#222"><text x="300" y="275">Temporal frequency (Hz)</text><text transform="translate(40 190) rotate(-90)">Rejection (dB)</text><text x="430" y="70" fill="#1f4e79">integrator</text><text x="430" y="90" fill="#b5552d">predictive, 40 frames</text><text x="70" y="312" font-size="12.5"><tspan font-weight="bold">Figure 4.</tspan> Rejection transfer functions measured on sky for the two controllers.</text></g></svg>`)}`;
// The links in a thread as each platform's own embedding service
// describes them: a post is headed by its writer with its words under, a
// video by its title with whose it is. The words are the platforms' own
// answers (read 2026-12-02; X's is as its documentation gives one); the
// pictures are drawn here, so the fixture needs no file.
const still = (ground, mark) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="${ground}"/><circle cx="240" cy="180" r="46" fill="rgb(0 0 0 / .55)"/><path d="M226 156v48l40-24z" fill="${mark}"/></svg>`)}`;
// A post on X read whole by the Worker, made up: its words, when it was written, two photos, a video's still and the post it quotes.
const photo = (ground, ink, w = 1200, h = 800) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${ground}"/><circle cx="${w * 0.7}" cy="${h * 0.3}" r="${h * 0.12}" fill="${ink}" opacity=".9"/><path d="M0 ${h}L${w * 0.3} ${h * 0.45}l${w * 0.2} ${h * 0.25}l${w * 0.15} -${h * 0.15}L${w} ${h}z" fill="${ink}" opacity=".55"/></svg>`)}`;
const LINKS = [
  {
    url: 'https://x.com/aomeeting/status/1803412345678901234', site: 'X', title: 'AO Meeting (@AOmeeting)', author: null, picture_url: null,
    description: 'The programme for June is out, and the poster hall is full: 212 posters over two evenings, the most we have had.\n\nDay one is wavefront sensing and control, day two is instruments and on-sky results. Poster boards are A0 portrait; bring your own pins. Talks are recorded, posters are not, so come and argue in person.\n\nFull programme: https://aomeeting.example/programme',
    post: {
      posted_at: '2026-06-19T14:03:22.000Z',
      media: [
        { kind: 'photo', picture_url: photo('#2b3a55', '#f1c27d'), video_url: null, width: 1200, height: 800, alt: 'The poster hall before the doors open' },
        { kind: 'photo', picture_url: photo('#5b7a66', '#f4f1e8'), video_url: null, width: 1200, height: 800, alt: 'The dome at dusk' },
        { kind: 'video', picture_url: photo('#7a4b3a', '#f6e7d2', 1280, 720), video_url: null, width: 1280, height: 720, alt: null },
      ],
      quoted: { author: 'Sky Loop (@skyloop)', words: 'Who is going this year? We are bringing the predictive controller results from the spring run.' },
    },
  },
  { url: 'https://x.com/jack/status/20', site: 'X', title: 'jack (@jack)', description: 'just setting up my twttr', author: null, picture_url: null },
  { url: 'https://bsky.app/profile/bsky.app/post/3l6oveex3ii2l', site: 'Bluesky', title: 'Bluesky (@bsky.app)', description: '👋 Bluesky is an open social network that gives creators independence from platforms, developers the freedom to build, and users a choice in their experience. We\u2019re so excited to have you here!\n\nWe share Bluesky updates & news from this account. A quick orientation thread: 🧵✨', author: null, picture_url: null },
  { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', site: 'YouTube', title: 'Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)', description: null, author: 'Rick Astley', picture_url: still('#7d8ea3', '#fff') },
  { url: 'https://vimeo.com/76979871', site: 'Vimeo', title: 'The New Vimeo Player (You Know, For Videos)', description: 'It may look (mostly) the same on the surface, but under the hood we totally rebuilt our player. Here\u2019s a quick rundown of some of the coolest new features:\n\n\u2022 Lightning fast playback\n\u2022 Redesigned Share screen', author: 'Vimeo', picture_url: still('#1c2a3a', '#19b7ea') },
  // Papol's own links: an invitation to the fixture project, and a paper.
  { url: 'https://github.com/ao-telemetry/window-fits/blob/main/notebooks/2026-11-window-length-per-night.ipynb', site: 'GitHub', title: 'window-fits/2026-11-window-length-per-night.ipynb', description: 'Fits of the predictor\u2019s window length to each night\u2019s telemetry, November 2026.', author: null, picture_url: null },
  { url: 'https://papol.io/projects/join/Ab3dE5gH7j', kind: 'invitation', site: 'Papol', title: 'Adaptive optics control', description: 'Kept by Dana Okafor', author: null, picture_url: null },
  { url: `https://papol.io/paper/${P_SURVEY.slice(0, 32)}`, kind: 'paper', site: 'Papol', title: 'A survey of predictive control for telescopes', description: 'S. Olsen · 2023 · Annual Review of Astronomy and Astrophysics', author: null, picture_url: null },
];
const threadState = () => [
  {
    uuid: 'e2b2c3d4-0000-4000-8000-000000000070', user: ana, is_mine: false, paper_sha256: P_SURVEY, page: 7, y: 0.42, mark: 'W1s3LDAuMTMsMC44NywwLjQyLDAuMDIxXV0=', box: null,
    excerpt: 'Predictive control recovers most of the servo-lag error only when the wind profile is stationary over the fitting window; in the two-layer case the gain halves.',
    picture_url: null, words: 'Is the two-layer case the one we care about? Our site is closer to three most nights.', created_at: hoursAgo(9),
    reactions: [reaction('🤔', ['Ben Hall', 'Dana Okafor'], true), reaction('👀', ['Ben Hall'])],
    replies: [
      { uuid: 'e2b2c3d4-0000-4000-8000-000000000071', user: ben, body: 'Three, and the top one moves fast. I would not trust the halving either way until we fit it to our own telemetry.', created_at: hoursAgo(6), is_mine: false, reactions: [reaction('👍', ['Ana Ruiz', 'Dana Okafor'], true)] },
      { uuid: 'e2b2c3d4-0000-4000-8000-000000000072', user: me, body: 'I have last month\u2019s telemetry. Give me a day.', created_at: hoursAgo(5), is_mine: true, reactions: [reaction('🙏', ['Ana Ruiz']), reaction('🎉', ['Ben Hall', 'Ana Ruiz'])] },
      { uuid: 'e2b2c3d4-0000-4000-8000-000000000073', user: ana, body: '@Dana Okafor wild idea while you are at it: fit the window length too, instead of fixing it.', created_at: hoursAgo(1), is_mine: false, mentions: [{ uuid: ME, name: 'Dana Okafor' }] },
    ],
  },
  {
    uuid: 'e2b2c3d4-0000-4000-8000-000000000075', user: ben, is_mine: false, paper_sha256: P_SURVEY, page: 12, y: 0.3, mark: null, box: 'WzEyLDAuMSwwLjMsMC44LDAuMjhd',
    excerpt: null, picture_url: CLIP, words: 'Look where the two curves cross. Below that the predictor buys us nothing.', created_at: hoursAgo(30),
    replies: [
      { uuid: 'e2b2c3d4-0000-4000-8000-000000000076', user: ana, body: 'And our vibration peak sits right at the crossing. Unlucky.', created_at: hoursAgo(27), is_mine: false },
    ],
  },
  {
    uuid: 'e2b2c3d4-0000-4000-8000-000000000078', user: ana, is_mine: false, paper_sha256: null, page: null, y: null, mark: null, box: null,
    excerpt: null, picture_url: null, words: 'Who is going to the adaptive optics meeting in June? I could use someone to split a **poster session** with. Draft and abstract attached:\n\n- the figure is the one from our last run\n- the abstract is due on the 12th', created_at: hoursAgo(50),
    files: [{ uuid: 'e2b2c3d4-0000-4000-8000-000000000101', name: 'poster-figure.png', mime: 'image/png', size: 184320, is_picture: true, url: CLIP }, { uuid: 'e2b2c3d4-0000-4000-8000-000000000102', name: 'abstract-draft.pdf', mime: 'application/pdf', size: 412877, is_picture: false, url: '/thread-files/e2b2c3d4-0000-4000-8000-000000000102' }],
    replies: [
      { uuid: 'e2b2c3d4-0000-4000-8000-000000000079', user: ben, body: 'Me, if the travel money comes through. Three posts to try the cards on: https://x.com/aomeeting/status/1803412345678901234 https://x.com/jack/status/20 and https://bsky.app/profile/bsky.app/post/3l6oveex3ii2l', created_at: hoursAgo(47), is_mine: false },
      { uuid: 'e2b2c3d4-0000-4000-8000-00000000007a', user: ana, body: 'And two videos, one from each place: https://www.youtube.com/watch?v=dQw4w9WgXcQ\n\nhttps://vimeo.com/76979871', created_at: hoursAgo(44), is_mine: false },
      { uuid: 'e2b2c3d4-0000-4000-8000-00000000007b', user: me, body: `If you come, join the project first: https://papol.io/projects/join/Ab3dE5gH7j and skim https://papol.io/paper/${P_SURVEY.slice(0, 32)} on the way.`, created_at: hoursAgo(40), is_mine: true },
    ],
  },
  // A thread whose words carry an address: written short in the Lounge's
  // row, and under a card on its own page.
  {
    uuid: 'e2b2c3d4-0000-4000-8000-000000000084', user: ben, is_mine: false, paper_sha256: null, page: null, y: null, mark: null, box: null,
    excerpt: null, picture_url: null, words: 'The per-night fits are in https://github.com/ao-telemetry/window-fits/blob/main/notebooks/2026-11-window-length-per-night.ipynb if anyone wants to check my windows.', created_at: hoursAgo(3),
    replies: [],
  },
  {
    uuid: 'e2b2c3d4-0000-4000-8000-000000000080', user: me, is_mine: true, paper_sha256: P_LEARN, page: 3, y: 0.6, mark: 'W1szLDAuMTMsMC44NywwLjYsMC4wMjFdXQ==', box: null,
    excerpt: 'Twelve examples suffice when the prior is the instrument\u2019s own interaction matrix.', picture_url: null, words: null, created_at: daysAgo(3), reactions: [reaction('💡', ['Ana Ruiz'])], replies: [],
  },
  // A thread whose words run long, over several paragraphs: the Lounge's row
  // keeps to a few lines of them, and its own page has them whole.
  {
    uuid: 'e2b2c3d4-0000-4000-8000-000000000086', user: ana, is_mine: false, paper_sha256: null, page: null, y: null, mark: null, box: null,
    excerpt: null, picture_url: null, words: 'I went back through all of last month\u2019s closed-loop telemetry to see whether the window length matters as much as the survey says. Short version: it does, but not in the direction I expected.\n\nOn the calm nights a longer window wins by a clear margin, as the paper predicts. On the nights when the top layer is moving fast, anything past about forty frames is worse than no prediction at all, because the fit is chasing wind that has already gone. That is most of our nights between November and February.\n\nSo I think we should stop arguing about one best window and fit it per night, or even per hour, from the first few minutes of telemetry. I have a rough notebook that does this and I can clean it up by Friday if people think it is worth a group meeting.', created_at: hoursAgo(4),
    replies: [
      { uuid: 'e2b2c3d4-0000-4000-8000-000000000087', user: ben, body: 'Worth a meeting. Bring the forty-frame plot.', created_at: hoursAgo(3.5), is_mine: false },
    ],
  },
  // And one whose words hold a name too long to break at a space.
  {
    uuid: 'e2b2c3d4-0000-4000-8000-000000000088', user: ben, is_mine: false, paper_sha256: null, page: null, y: null, mark: null, box: null,
    excerpt: null, picture_url: null, words: 'The column to plot is `closed_loop_residual_wavefront_error_rms_nm_per_subaperture_after_predictive_filter_window_length_fit_per_night_v3_final` and nothing else in that table is trustworthy yet.', created_at: hoursAgo(8),
    replies: [],
  },
];
let threadsNow = threadState();
// The threads of the project's own lounge: started there by its members,
// seen by them alone. The first is news to the member.
const projectThreadState = () => [
  {
    uuid: 'e2b2c3d4-0000-4000-8000-000000000060', user: ana, is_mine: false, project_uuid: PROJECT, paper_sha256: null, page: null, y: null, mark: null, box: null, excerpt: null, picture_url: null,
    words: 'Bench time is ours on the **14th and 15th**. Which loop delay do we fit first: the one from the survey, or our own from last month?', created_at: hoursAgo(7),
    reactions: [reaction('👍', ['Ben Hall', 'Dana Okafor'], true)],
    replies: [
      { uuid: 'e2b2c3d4-0000-4000-8000-000000000061', user: ben, body: 'Ours. The survey assumes half the delay we measured, so its fit tells us little about this bench.', created_at: hoursAgo(4), is_mine: false, reactions: [] },
      { uuid: 'e2b2c3d4-0000-4000-8000-000000000062', user: mia, body: '@Dana Okafor can you bring last month\u2019s telemetry? I will have the predictor ready to run against it.', created_at: hoursAgo(2), is_mine: false, mentions: [{ uuid: ME, name: 'Dana Okafor' }], reactions: [] },
    ],
  },
  {
    uuid: 'e2b2c3d4-0000-4000-8000-000000000064', user: me, is_mine: true, project_uuid: PROJECT, paper_sha256: null, page: null, y: null, mark: null, box: null, excerpt: null, picture_url: null,
    words: 'Draft outline for the group meeting is on the Plan board. Tell me what is missing before Friday.', created_at: daysAgo(3),
    reactions: [], replies: [
      { uuid: 'e2b2c3d4-0000-4000-8000-000000000065', user: ana, body: 'A slide on why the integrator saturates would help the newcomers.', created_at: daysAgo(2.5), is_mine: false, reactions: [] },
    ],
  },
];
let projectThreadsNow = projectThreadState();
const everyThread = () => [...threadsNow, ...projectThreadsNow];
const inProject = (thread) => (thread?.project_uuid ? { project: { uuid: PROJECT, name: 'Adaptive optics control' }, mentionable: [ana, ben, mia] } : {});
const threadRow = (thread, isNew) => {
  const lines = [{ user: thread.user, did: 'started', at: thread.created_at }];
  for (const reply of thread.replies) {
    const line = lines.find((l) => l.user.uuid === reply.user.uuid);
    if (!line) lines.push({ user: reply.user, did: 'replied', at: reply.created_at });
    else if (line.did === 'replied') line.at = reply.created_at;
  }
  return { kind: 'thread', key: `thread:${thread.uuid}`, at: thread.replies.at(-1)?.created_at ?? thread.created_at, is_new: isNew, thread, paper: thread.paper_sha256 ? paperOut(papers.find((p) => p.sha256 === thread.paper_sha256)) : null, lines };
};
const roomRows = () => {
  const line = (user, did, at, more = {}) => ({ user, did, at, words: null, dig: null, ...more });
  const rows = [
    { kind: 'paper', key: `paper:${P_SURVEY}`, paper: paperOut(papers[2]), fondness: roomFondness(papers[2]), in_my_nook: true, at: hoursAgo(2), is_new: true, lines: [
      line(ben, 'posted', hoursAgo(2), { words: friendDig.posts[0].body, dig: { uuid: FRIEND_DIG, page: null, on: 'paper', owner: ana, post_count: 1 } }),
      line(ana, 'dug', hoursAgo(7), { words: friendDig.text, dig: { uuid: FRIEND_DIG, page: null, on: 'paper', owner: ana, post_count: 1 } }),
      line(ana, 'dug', hoursAgo(9), { words: friendMarkDig.text, dig: { uuid: FRIEND_MARK_DIG, page: 5, on: 'ink', owner: ana, post_count: 0 } }),
    ] },
    { kind: 'paper', key: `paper:${P_LEARN}`, paper: paperOut(papers[0]), fondness: roomFondness(papers[0]), in_my_nook: false, at: hoursAgo(5), is_new: true, lines: [
      line(ben, 'thought', hoursAgo(5), { words: 'Worth trying on the bench this month.' }),
      line(ana, 'added', hoursAgo(30)),
    ] },
    // What the member did themselves, as their friends see it.
    { kind: 'paper', key: `paper:${papers[1].sha256}`, paper: paperOut(papers[1]), fondness: roomFondness(papers[1]), in_my_nook: true, at: hoursAgo(20), is_new: false, lines: [
      line(me, 'added', hoursAgo(20), { words: 'The delay estimate in section 3 is what we need.' }),
    ] },
    { kind: 'board', key: 'board:1', user: ana, board: { uuid: BOARD_MAP, name: 'Wavefront sensors compared', description: null, item_count: 7 }, at: daysAgo(4), is_new: false },
    { kind: 'paper', key: `paper:${P_PYRAMID}`, paper: paperOut(papers[3]), fondness: roomFondness(papers[3]), in_my_nook: false, at: daysAgo(9), is_new: false, lines: [
      line(ana, 'added', daysAgo(9)),
    ] },
    { kind: 'project', key: `project:${closed.uuid}`, project: { uuid: closed.uuid, name: closed.name, description: 'Which sensor for which seeing.', is_member: false, asked: false }, at: daysAgo(11), is_new: false, lines: [{ user: ana, did: 'joined', at: daysAgo(11) }] },
  ];
  rows.push(...threadsNow.map((thread, at) => threadRow(thread, at === 0)));
  return rows.sort((a, b) => b.at.localeCompare(a.at));
};

let emailsNow = {};
function answer(method, path, search, sent = {}) {
  if (bare.yes && method === 'GET') {
    if (path === '/friends' || path === '/friends/settings') return bare.friends ? { ...friendState(), requests: [] } : { friends: [], requests: [], sent: [], sent_people: [] };
    if (path === '/friends/suggestions') return [];
    if (path === '/room') return { friend_count: bare.friends ? 2 : 0, seen_at: daysAgo(1), since: daysAgo(28), rows: [], projects: [], project_invitations: [] };
    if (path === '/projects' || path === '/my/digs' || path === '/announcements') return [];
    if (path === `/projects/${PROJECT}`) return { ...project, papers: [], digs: [], threads: [] };
    if (path === `/users/${ME}/nook`) { bare.yes = false; try { return { ...answer(method, path, search, sent), unkept: [] }; } finally { bare.yes = true; } }
  }
  // A pin pressed on one of the member's papers: kept, as Papol would.
  // A paper removed from the member's nook: gone from it, and still a paper.
  const removing = method === 'DELETE' && path.match(/^\/papers\/([0-9a-f]+)$/);
  if (removing) {
    const sha256 = [...papers, ...NOOK_ONLY].find((p) => p.sha256.startsWith(removing[1]))?.sha256;
    if (sha256) removedNow.add(sha256);
    return { message: 'Paper removed from your nook' };
  }
  const pinning = method === 'PUT' && typeof sent.pinned === 'boolean' && path.match(/^\/papers\/([0-9a-f]+)$/);
  if (pinning) {
    const sha256 = [...papers, ...NOOK_ONLY].find((p) => p.sha256.startsWith(pinning[1]))?.sha256;
    if (sha256 && sent.pinned) pinnedNow.add(sha256);
    else if (sha256) pinnedNow.delete(sha256);
  }
  const fond = method === 'PUT' && 'fondness' in sent && path.match(/^\/papers\/([0-9a-f]+)$/);
  if (fond) {
    const sha256 = [...papers, ...NOOK_ONLY].find((p) => p.sha256.startsWith(fond[1]))?.sha256;
    if (sha256 && sent.fondness) { fondnessNow.set(sha256, sent.fondness); fondnessTaken.delete(sha256); }
    else if (sha256) { fondnessNow.delete(sha256); fondnessTaken.add(sha256); }
  }
  const summed = method === 'PUT' && 'summary' in sent && path.match(/^\/papers\/([0-9a-f]+)$/);
  if (summed) {
    const sha256 = [...papers, ...NOOK_ONLY].find((p) => p.sha256.startsWith(summed[1]))?.sha256;
    if (sha256 && sent.summary) summaryNow.set(sha256, sent.summary);
    else if (sha256) summaryNow.delete(sha256);
  }
  // A paper moved to another of the member's shelves: kept there.
  const shelving = method === 'PUT' && typeof sent.shelf_uuid === 'string' && path.match(/^\/papers\/([0-9a-f]+)$/);
  if (shelving) {
    const sha256 = [...papers, ...NOOK_ONLY].find((p) => p.sha256.startsWith(shelving[1]))?.sha256;
    if (sha256) shelvedNow.set(sha256, sent.shelf_uuid);
  }
  // Each picture loads the app afresh: the project is back.
  if (path === '/auth/me') { joined.asks = joinedAsks.yes; for (const key of ['shows_in_lounge', 'shows_in_nook', 'shows_private_shelf']) project[key] = false; project.shows_in_lounge = listedInLounge.yes; deleted = false; closed.asked = false; invitationAnswer = null; project.invitations = [{ user: outsiders[1], invited_at: daysAgo(1) }]; friendsNow = friendState(); suggestionsNow = suggestionState(); threadsNow = threadState(); projectThreadsNow = projectThreadState(); threadsSeen.clear(); project.name = PROJECT_NAME; digReactionsNow = digReactionState(); postedNow.clear(); friendDig.posts.splice(1); }
  // Friends: what the member's friends say now, changed by each answer.
  if (path === '/friends' || path === '/friends/settings') {
    return friendsNow;
  }
  if (path === '/friends/people') {
    const q = (search.get('q') ?? '').toLowerCase();
    return [mia, ...outsiders].filter((u) => u.display_name.toLowerCase().includes(q));
  }
  const friendAct = path.match(/^\/friends\/([0-9a-f-]{36})(\/accept|\/decline)?$/);
  if (friendAct) {
    const who = [ana, ben, mia, leo, ...outsiders, ...suggestionsNow.map((s) => s.user)].find((u) => u.uuid === friendAct[1]);
    const asked = friendsNow.requests.find((r) => r.user.uuid === friendAct[1]);
    if (friendAct[2] === '/accept' && asked) friendsNow.friends.push({ user: asked.user, since: hoursAgo(0) });
    if (friendAct[2]) friendsNow.requests = friendsNow.requests.filter((r) => r !== asked);
    else if (method === 'POST' && who) { friendsNow.sent.push(who.uuid); friendsNow.sent_people.unshift({ user: who, asked_at: hoursAgo(0) }); }
    else if (method === 'DELETE') {
      friendsNow.sent = friendsNow.sent.filter((uuid) => uuid !== friendAct[1]);
      friendsNow.sent_people = friendsNow.sent_people.filter((s) => s.user.uuid !== friendAct[1]);
      friendsNow.friends = friendsNow.friends.filter((f) => f.user.uuid !== friendAct[1]);
    }
    return friendsNow;
  }
  // People to ask: one from a project, two by friends in common.
  // Nobody already asked is among them.
  if (path === '/project-suggestions') return [];
  if (path === '/friends/suggestions') return suggestionsNow.filter((s) => !friendsNow.sent.includes(s.user.uuid));
  const hidden = path.match(/^\/friends\/suggestions\/([0-9a-f-]{36})$/);
  if (hidden) { suggestionsNow = suggestionsNow.filter((s) => s.user.uuid !== hidden[1]); return suggestionsNow; }
  // A file about to be attached: the pictures pretend the bucket has it.
  if (method === 'POST' && path === '/files/upload-address') return { stored: true, file_path: `blobs/${sent.sha256}` };
  // Whom words name: the friends asked for whose names are in them.
  // A thread started in the Lounge itself, from no paper, with what was attached.
  if (method === 'POST' && path === '/threads') {
    const files = (sent.files ?? []).map((f, at) => ({ uuid: `e2b2c3d4-0000-4000-8000-0000000001${10 + at}`, name: f.name, mime: f.mime, size: f.size, is_picture: /^image\//.test(f.mime ?? ''), is_video: /^video\//.test(f.mime ?? ''), url: /^video\//.test(f.mime ?? '') ? VIDEO_CLIP : CLIP }));
    const thread = { uuid: 'e2b2c3d4-0000-4000-8000-000000000099', user: me, is_mine: true, project_uuid: sent.project_uuid ?? null, paper_sha256: null, page: null, y: null, mark: null, box: null, excerpt: null, picture_url: null, words: sent.words, created_at: hoursAgo(0), files, mentions: namedIn(sent.words, sent.mentions), replies: [] };
    if (sent.project_uuid) projectThreadsNow = [thread, ...projectThreadsNow];
    else threadsNow = [thread, ...threadsNow];
    return { ...thread, paper: null, ...inProject(thread) };
  }
  // An emoji set on a thread, a reply, a dig or a post, or the member's own taken back.
  const reacting = (method === 'PUT' || method === 'DELETE') && path.match(/^\/reactions\/(thread|reply|dig|post)\/([0-9a-f-]{36})$/);
  if (reacting) {
    const uuid = reacting[2];
    const emoji = method === 'PUT' ? sent.emoji : search.get('emoji');
    const held = [...everyThread(), ...everyThread().flatMap((t) => t.replies), friendDig, ...friendDig.posts].find((x) => x.uuid === uuid);
    const was = held ? held.reactions ?? [] : reactionsAt(uuid);
    const at = was.find((r) => r.emoji === emoji);
    const next = method === 'PUT'
      ? (at ? was.map((r) => (r === at && !r.mine ? reaction(emoji, [...r.who, me.display_name], true) : r)) : [...was, reaction(emoji, [me.display_name], true)])
      : was.flatMap((r) => (r !== at || !r.mine ? [r] : r.count > 1 ? [reaction(emoji, r.who.filter((name) => name !== me.display_name))] : []));
    if (held) held.reactions = next; else digReactionsNow.set(uuid, next);
    return { reactions: next };
  }
  // A thread read for its jacket, with its paper.
  const read = method === 'GET' && path.match(/^\/threads\/([0-9a-f-]{36})$/);
  if (read) {
    const thread = everyThread().find((t) => t.uuid === read[1]);
    return thread ? { ...thread, paper: thread.paper_sha256 ? paperOut(papers.find((p) => p.sha256 === thread.paper_sha256)) : null, mentionable: [ana, ben], ...inProject(thread) } : undefined;
  }
  // The links in what was said in a thread, as their pages describe themselves.
  const linked = method === 'GET' && path.match(/^\/threads\/([0-9a-f-]{36})\/link-previews$/);
  if (linked) {
    const previews = {};
    for (const said of [everyThread().find((t) => t.uuid === linked[1]), ...(everyThread().find((t) => t.uuid === linked[1])?.replies ?? [])]) {
      const found = LINKS.filter((link) => (said?.words ?? said?.body ?? '').includes(link.url));
      if (found.length) previews[said.uuid] = found;
    }
    return { previews };
  }
  // A reply in a thread, a reply taken back, a thread removed.
  const replying = method === 'POST' && path.match(/^\/threads\/([0-9a-f-]{36})\/replies$/);
  if (replying) {
    const thread = everyThread().find((t) => t.uuid === replying[1]);
    thread.replies.push({ uuid: `e2b2c3d4-0000-4000-8000-0000000000${90 + thread.replies.length}`, user: me, body: sent.body, created_at: hoursAgo(0), is_mine: true, mentions: namedIn(sent.body, sent.mentions),
      files: (sent.files ?? []).map((f, at) => ({ uuid: `e2b2c3d4-0000-4000-8000-0000000001${20 + at}`, name: f.name, mime: f.mime, size: f.size, is_picture: /^image\//.test(f.mime ?? ''), is_video: /^video\//.test(f.mime ?? ''), url: /^video\//.test(f.mime ?? '') ? VIDEO_CLIP : CLIP })) });
    return thread;
  }
  // A thread's own words reworded, and a reply.
  const reworded = method === 'PUT' && path.match(/^\/threads\/([0-9a-f-]{36})$/);
  if (reworded) {
    const thread = everyThread().find((t) => t.uuid === reworded[1]);
    Object.assign(thread, { words: sent.words || null, edited_at: hoursAgo(0), mentions: namedIn(sent.words, sent.mentions) });
    return thread;
  }
  const resaid = method === 'PUT' && path.match(/^\/thread-replies\/([0-9a-f-]{36})$/);
  if (resaid) {
    const thread = everyThread().find((t) => t.replies.some((r) => r.uuid === resaid[1]));
    Object.assign(thread.replies.find((r) => r.uuid === resaid[1]), { body: sent.body, edited_at: hoursAgo(0), mentions: namedIn(sent.body, sent.mentions) });
    // What it carries, where that was said anew: one there already by its uuid, a new one as it was uploaded.
    const reply = thread.replies.find((r) => r.uuid === resaid[1]);
    if (sent.files) reply.files = sent.files.map((f, at) => (reply.files ?? []).find((had) => had.uuid === f.uuid) ?? { uuid: `e2b2c3d4-0000-4000-8000-0000000001${30 + at}`, name: f.name, mime: f.mime, size: f.size, is_picture: /^image\//.test(f.mime ?? ''), is_video: /^video\//.test(f.mime ?? ''), url: /^video\//.test(f.mime ?? '') ? VIDEO_CLIP : CLIP });
    return thread;
  }
  const unsaid = method === 'DELETE' && path.match(/^\/thread-replies\/([0-9a-f-]{36})$/);
  if (unsaid) {
    const thread = everyThread().find((t) => t.replies.some((r) => r.uuid === unsaid[1]));
    thread.replies = thread.replies.filter((r) => r.uuid !== unsaid[1]);
    return thread;
  }
  const dropped = method === 'DELETE' && path.match(/^\/threads\/([0-9a-f-]{36})$/);
  if (dropped) { threadsNow = threadsNow.filter((t) => t.uuid !== dropped[1]); projectThreadsNow = projectThreadsNow.filter((t) => t.uuid !== dropped[1]); return { message: 'Thread removed' }; }
  if (path === '/room/news') return { news: true };
  if (path === '/room') {
    return {
      friend_count: friendsNow.friends.length, seen_at: daysAgo(1), since: daysAgo(28),
      rows: roomRows(),
      // The project, when the member listed it in their Lounge (Manage).
      projects: project.shows_in_lounge ? [project] : [],
      // The project a keeper invited the member to, until they answer.
      project_invitations: invitationWaits() ? [{ project: invitedTo, invited_by: leo, invited_at: hoursAgo(0.2) }] : [],
    };
  }
  if (/^\/papers\/[0-9a-f]+\/mark-digs$/.test(path)) return { digs: P_SURVEY.startsWith(path.split('/')[2]) ? personalMarks.map((d) => ({ ...personalOf(d), project_uuid: null, excerpt: d.text, post_count: 0, unread: 0, is_new: false, voices: [me], last_post: { user: me, excerpt: d.text, created_at: d.created_at }, whole: personalOf(d) })) : [] };
  if (/^\/papers\/[0-9a-f]+\/friend-digs$/.test(path)) return { digs: P_SURVEY.startsWith(path.split('/')[2]) ? [{ ...friendDigListed, whole: friendDig }, { ...friendMarkDigListed, whole: friendMarkDig }] : [] };
  if (path === `/digs/${FRIEND_DIG}`) return friendDig;
  if (path === `/digs/${FRIEND_MARK_DIG}`) return friendMarkDig;
  if (path === `/digs/${FRIEND_DIG}/posts` && method === 'POST') {
    friendDig.posts.push(postSent(`f1000000-0000-4000-8000-0000000000${60 + friendDig.posts.length}`, sent));
    return friendDig;
  }
  // What a dig of the member's own carries on its own words: one there
  // already stays, by its uuid; a new one is as the pictures sent it.
  const carrying = method === 'PUT' && path.match(/^\/digs\/([0-9a-f-]+)\/files$/);
  const carrier = carrying && personal.find((d) => d.uuid === carrying[1]);
  if (carrier) {
    const held = carrier.files ?? [];
    carrier.files = (sent.files ?? []).map((f, at) => held.find((h) => h.uuid === f.uuid)
      ?? { uuid: `f4b2c3d4-0000-4000-8000-${String(Date.now() % 1e6).padStart(6, '0')}${String(at).padStart(6, '0')}`, name: f.name, mime: f.mime, size: f.size, is_picture: /^image\//.test(f.mime ?? ''), is_video: /^video\//.test(f.mime ?? ''), url: /^video\//.test(f.mime ?? '') ? VIDEO_CLIP : CLIP });
    return personalOf(carrier);
  }
  // The member digs the survey itself, where a picture took their dig away.
  if (method === 'POST' && path === '/digs' && sent.subject === subject.paperSurvey.key && undug.yes) {
    undug.yes = false;
    Object.assign(personal[0], { text: sent.text, created_at: hoursAgo(0), edited_at: null, files: [] });
    postedNow.delete(personal[0].uuid);
    return personalOf(personal[0]);
  }
  // The member rewords a dig of their own.
  const digReworded = method === 'PUT' && path.match(/^\/digs\/([0-9a-f-]+)$/);
  const rewordedDig = digReworded && personal.find((d) => d.uuid === digReworded[1]);
  if (rewordedDig) {
    Object.assign(rewordedDig, { text: sent.text, edited_at: hoursAgo(0) });
    return personalOf(rewordedDig);
  }
  // A post in one of the project's digs, or in one of the member's own.
  const posting = method === 'POST' && path.match(/^\/digs\/([0-9a-f-]+)\/posts$/);
  if (posting && personal.some((d) => d.uuid === posting[1])) {
    const made = postedNow.get(posting[1]) ?? [];
    postedNow.set(posting[1], [...made, postSent(`f5000000-0000-4000-8000-${String(made.length).padStart(4, '0')}${posting[1].slice(-8)}`, sent)]);
    return personalOf(personal.find((d) => d.uuid === posting[1]));
  }
  if (posting && digs.some((d) => d.uuid === posting[1])) {
    const made = postedNow.get(posting[1]) ?? [];
    postedNow.set(posting[1], [...made, postSent(`f3000000-0000-4000-8000-${String(made.length).padStart(4, '0')}${posting[1].slice(-8)}`, sent)]);
    return digOf(posting[1]);
  }
  if (path === '/auth/me' || path === '/auth/profile') {
    const admin = process.env.PAPOL_ADMIN === '1';
    // How often each email comes, as Preferences left it.
    if (path === '/auth/me') emailsNow = { lounge_activity: 'daily', thread_activity: 'now', friend_request: 'now', project_invitation: 'now', ...(admin ? { feedback_report: 'now' } : {}) };
    else if (method === 'PUT') emailsNow = { ...emailsNow, ...sent.emails };
    return { ...me, is_admin: admin, email: 'dana@example.org', emails: emailsNow };
  }
  if (path === '/notifications/seen' && method === 'POST') {
    inboxSeen.yes = true;
    return { message: 'Notifications seen marked read' };
  }
  if (path === '/notifications') {
    const note = (n, content, h, read, more = {}) => ({ uuid: `fa000000-0000-4000-8000-00000000000${n}`, content, created_at: hoursAgo(h), read: read || inboxSeen.yes, kind: null, link: null, actor: null, ...more });
    return {
      notifications: [
        ...(invitationWaits() ? [note(0, 'Leo Marsh invites you to join Telescope scheduling.', 0.2, false, { kind: 'project_invitation', link: `/project/${INVITED}`, actor: leo, waiting: true })] : []),
        ...(project.asks.length ? [note(7, 'Leo Marsh asks to join Adaptive optics control.', 1, false, { kind: 'project_ask', link: `/project/${PROJECT}`, actor: leo, waiting: true })] : []),
        // An emoji set on something of the reader's: a line that leads to it.
        note(8, 'Ben Hall reacted 🔥 to your reply in a thread.', 0.3, false, { kind: 'reaction', link: '/thread/e2b2c3d4-0000-4000-8000-000000000078#reply-e2b2c3d4-0000-4000-8000-00000000007b', actor: ben }),
        note(9, 'Mia Tanaka reacted 👏 to your dig on A survey of predictive control for telescopes.', 0.6, false, { kind: 'reaction', link: `/paper/${P_SURVEY.slice(0, 32)}`, actor: mia }),
        note(5, 'Mia Tanaka asks to be friends.', 4, false, { kind: 'friend_request', link: `/u/${MIA}`, actor: mia, waiting: true }),
        note(6, 'Ben Hall posted in your dig on “A survey of predictive control for telescopes”.', 2, false, { kind: 'dig_post', link: `/paper/${P_SURVEY.slice(0, 32)}`, actor: ben }),
        note(1, 'Ben Hall replied in your dig on “Error dynamics in adaptive optics loops”.', 3, false),
        note(2, 'Mia Tanaka joined Adaptive optics control.', 26, false),
        note(3, 'Ana Reyes added “A survey of predictive control for telescopes” to Adaptive optics control.', 24 * 6, true),
        note(4, 'Welcome to Papol, Dana Okafor. Your nook is where you keep the papers you read: add a PDF, read it in Papol, and keep your summary and digs with it. Each shelf is public or private, so you choose what others see. In the Lounge, ask people to be friends to see what they are reading.', 24 * 40, true),
      ],
      unread_count: 6,
    };
  }
  if (path === '/admin-messages/pending') return [];
  // The announcements Papol emailed, as the member's page lists them:
  // the letters as they were sent.
  if (path === '/announcements') return [
    { uuid: 'fc000000-0000-4000-8000-000000000006', subject: "Organize your digs with tags", sent_at: "2026-12-09T17:26:44.615Z", body: "# Organize your digs with tags\n\n*December 9, 2026*\n\nHello,\n\nAt Papol, we believe the purpose of reading is to discover ideas.  **Digs** are how you record these ideas. \n\nWe strive to make Papol experience effortless. You can now tag your digs to keep them organized. Use tags for questions, insights, todos, or whatever fits the way you read. Just type # while writing a dig.\n\nTo see all your digs, open [Digs](https://papol.io/digs) in the left rail of your nook.\n\n![Typing # in a dig beside a page lists your tags under the caret](https://papol.io/assets/letters/dig-tags.png)\n\nThe Papol team\n\nP.S. If you don't already know, in the Papol viewer, press A and place an anchor to start a dig." },
    { uuid: 'fc000000-0000-4000-8000-000000000005', subject: "Papol's navigation now works on scanned papers", sent_at: "2026-12-01T21:23:19.726Z", body: "# Papol's navigation now works on scanned papers\n\n*December 1, 2026*\n\nHello,\n\nMany older papers are stored as pictures. We now run OCR on these papers\nto support Papol's signature navigation features.\n\nTry [this paper](https://papol.io/viewer/?pdf=f0fdb6a3c196aee3a05c171ba53a7a45e99e2a318bb5400761eb07ce04bc9a5b)\nand hover and click around.\n\n![The pointer glides between (HinA) and (AinH) on page 3, and each rule shows under its line](https://papol.io/assets/letters/scanned-hover.gif)\n\nThe Papol team" },
    { uuid: 'fc000000-0000-4000-8000-000000000004', subject: "Dark mode in Viewer", sent_at: "2026-11-25T19:14:20.775Z", body: "# Dark mode in Viewer\n\n*November 25, 2026*\n\nHello,\n\nPapol now supports dark mode. Open a paper, press the gear\nin the top bar, and turn on Dark mode.\n\n![A paper in dark mode, with the gear's menu open](https://papol.io/assets/letters/dark-mode.png)\n\nThe Papol team" },
    { uuid: 'fc000000-0000-4000-8000-000000000003', subject: "Papol's new feature: Friends", sent_at: "2026-11-22T23:47:08.232Z", body: "Hello,\n\nOur new Friends feature gives you the ability to control who can see your\nnotes on the papers.\n\n**Friends.** Friends can read your digs(Papol's term for notes) on the papers \nyou keep on a public shelf. Papers on a private shelf stay completely private to you.\n\n**Lounge.** You see new papers and boards your friends put on their public\nshelves, with their thoughts, ratings and digs.\n\nThe Papol team" },
    { uuid: 'fc000000-0000-4000-8000-000000000002', subject: "Telescoping: Papol is built for PL researchers", sent_at: "2026-09-30T12:49:34.146Z", body: "# Telescoping: Papol is building the best features for programming language researchers\n\n*September 30, 2026*\n\nHello,\n\nPapol exists to take the friction out of reading papers, and we are building\nthe best features for programming language researchers. Today we are\nlaunching our most exciting one yet: telescoping.\n\nIf you work in programming languages, you know the ritual. A proof cites\nT-App on page 8, the rule is defined on page 7, and you scroll back and forth\nuntil you have it memorised. Telescoping ends the scrolling: every mention of\na named rule in a paper now leads to the rule itself.\n\nThere are three ways to use it.\n\n**Hover.** Rest the pointer on a rule's name and the rule appears right under\nthe line you are reading. Move on and it is gone.\n\n![Resting the pointer on T-Var, T-Abs and T-App in turn shows each rule under the line](https://papol.io/assets/letters/telescoping-hover.gif)\n\n**Click.** Go to the rule's definition. Press `[` to return to where you were,\nand `]` to go there again.\n\n![Clicking T-App goes to its definition on page 7, then the bracket keys go back to page 8, to the rule again, and back](https://papol.io/assets/letters/telescoping-click.gif)\n\n**⌘ Click.** Keep a clip of the rule beside\nits name, so it stays with you as you read the proof. Drag clips to arrange\nthem.\n\n![⌘ clicking T-Var, T-Abs and T-App keeps each rule as a clip, set side by side under the line](https://papol.io/assets/letters/telescoping-clip.gif)\n\nTelescoping is live on papol.io today, and in the latest Papol for Mac.\n\n— the Papol Team" },
    { uuid: 'fc000000-0000-4000-8000-000000000001', subject: "What's new in Papol", sent_at: "2026-09-25T23:17:01.013Z", body: "# What's new in Papol\n\n*September 25, 2026*\n\nHello,\n\nThis week Papol migrated to Cloudflare's global cloud, and it now has its own\ndomain, papol.io. Your data and your visits to Papol are now backed by\nCloudflare's security and reliability, and you should notice Papol responding\nfaster. Here are this week's new features, the most useful first.\n\n## 1. Intelligent link navigation\n\nIn an ordinary PDF reader, clicking \"Figure 7\" takes you to its page, and you\nscroll and zoom to find the figure. In Papol, the figure appears centred and\nzoomed to fill your window, even in a two-column paper.\n\n![In a two-column paper, clicking \"Figure 7\" brings the figure to the middle of the window, zoomed to fill it; Back to page 7 returns to the paragraph](https://papol.io/letter-pictures/d5670bfbb38271c324eaad73208da009d19fb1cbee964bed3908f7695289d297.gif)\n\n## 2. Reverse citation\n\nTo see how a paper uses one source, you normally search for \"[47]\" and hope\nyou catch every mention. In Papol, click **[47]** and a card tells you\n\"Cited 7 times in this paper\"; ↑ and ↓ take you to each place while the card\nstays put.\n\n![Clicking [47] opens its card, \"Cited 7 times in this paper\"; the arrows step through each place, from page 3 to page 8](https://papol.io/letter-pictures/63ab5dce6a19d5fb757bb04b2437fed551405abba06e28e428585f23079626a3.gif)\n\n## 3. Folder Drop\n\nBring a literature review your AI agent gathers into Papol in one go: every\nPDF, with the agent's reason for picking each one. Click **Add a\nfolder**, give your agent the one-line prompt Papol shows you, and drop the\nfolder it fills onto any upload box.\n\n![The folder \"Transformers review\" dropped on the upload box: one new paper with the agent's note, one behind a paywall, one already in the nook, then Add 1 paper](https://papol.io/letter-pictures/46f5053f27a11a7558ca5b5dd64a55fa91332208646d06b3b3a4929d28d63d26.gif)\n\n## 4. Tiny links\n\nA share link now fits in any message: [papol.io/s/MTFplaGHa6](https://papol.io/s/MTFplaGHa6). The person\nyou send it to sees your annotations.\n\n## 5. Papol on your Mac\n\nThe Papol Mac app is released, and the latest version is 0.5.6. It works\noffline, so you can read your papers without an internet connection.\n\n## 6. Reading log\n\nSee how much of your week went to reading. **My activity** on your profile\nshows your reading time by day, week or month, and for each paper. Only you\ncan see it.\n\n![My activity by week, by month, paper by paper, and for one day](https://papol.io/letter-pictures/5081b411893efa8a4b1c32f2ddc95dc9e96ce91583a066a4a5853abef9cb1865.gif)\n\n\nThe Papol team" },
  ];
  // Reports as the admin page lists them: whatever the pages sent in this
  // visit, else one sent from the viewer with the steps before it.
  if (path === '/feedback' && method === 'POST') {
    const report = { uuid: `fb000000-0000-4000-8000-00000000000${reports.length + 1}`, ...sent, resolved: false, created_at: hoursAgo(0).slice(0, 19), user: me, user_email: 'dana@example.org' };
    reports.unshift(report);
    return report;
  }
  if (path === '/admin/feedback') return reports.length ? reports : [REPORT];
  if (path === '/admin/message-recipients') return ADMIN_ACCOUNTS;
  // Who is seen lately, for the admin page's first section.
  if (path === '/admin/users') {
    const seen = ADMIN_ACCOUNTS.slice(0, 3).map((account, i) => ({ ...account, is_admin: i === 0, created_at: hoursAgo(24 * 40 * (i + 1)), last_active_at: hoursAgo(i * 5), platform: i ? 'web' : 'macos', papers: 31 - i * 9, digs: 12 - i * 4, anchors: 5 - i, reading_recent_seconds: 9000 - i * 2500, reading_seconds: 90000 - i * 20000, friends: 4 - i, projects: 2 - (i > 1 ? 1 : 0) }));
    return { active_days: 7, new_days: 30, total_users: ADMIN_ACCOUNTS.length, active_count: seen.length, new_count: 0, active: seen, new: [] };
  }
  // Who may have reading aids prepared, as the admin has chosen so far.
  if (path === '/admin/aids') {
    return {
      configured: true,
      people: ADMIN_ACCOUNTS.filter((account) => aidsChosen.has(account.uuid)),
      projects: ADMIN_PROJECTS.map((project) => ({ ...project, can_prepare_aids: aidsChosen.has(project.uuid), aids_auto: aidsChosen.has(project.uuid) && aidsAuto.has(project.uuid) })).sort((a, b) => b.can_prepare_aids - a.can_prepare_aids || a.name.localeCompare(b.name)),
    };
  }
  const choosing = path.match(/^\/admin\/aids\/(?:users|projects)\/([^/]+)$/);
  if (choosing && method === 'PUT') {
    if ('can_prepare_aids' in sent) { if (sent.can_prepare_aids) aidsChosen.add(choosing[1]); else { aidsChosen.delete(choosing[1]); aidsAuto.delete(choosing[1]); } }
    if ('aids_auto' in sent) { if (sent.aids_auto) aidsAuto.add(choosing[1]); else aidsAuto.delete(choosing[1]); }
    return { uuid: choosing[1], can_prepare_aids: aidsChosen.has(choosing[1]), aids_auto: aidsAuto.has(choosing[1]) };
  }
  if (path === '/admin/tables') return { tables: [] };
  if (path === '/admin/emails') return { configured: true, sends: [] };
  // Email yet to go out: nothing held, and the Lounge's email to one user,
  // as jobs/lounge.ts makes it (its text, and the HTML a mail app shows).
  if (path === '/admin/emails/pending') return { emails: [] };
  if (path === '/admin/emails/pending/lounge') return { next: null, emails: [LOUNGE_EMAIL] };
  // A board started from the rail lands on the default shelf, newest first.
  if (path === '/boards' && method === 'POST') {
    const made = { ...nookBoard(3, sent.name, 0, SHELF, new Date().toISOString()) };
    NOOK_BOARDS.unshift(made);
    return made;
  }
  // A project started from the rail opens as the fixture's own.
  if (path === '/projects' && method === 'POST') return project;
  // Asked about one paper, each project says whether it holds it.
  if (path === '/projects' && method === 'GET' && noProjects.yes) return [];
  if (path === '/projects' && method === 'GET' && search.get('paper')) {
    return [{ ...summary, has_paper: papers.some((p) => p.sha256 === search.get('paper')) }, { ...other, has_paper: false }, closed];
  }
  if (path === '/projects') {
    const invited = invitedNow();
    const mine = invited.is_member ? [invited] : [], theirs = invited.is_member ? [closed] : [invited, closed];
    return deleted ? [other, ...mine, ...theirs] : left ? [other, ...mine, { ...leftSummary(), new_count: 0 }, ...theirs] : [summary, other, ...mine, ...theirs];
  }
  // The project the member is invited to: its door until they accept,
  // then an empty desk; Not now leaves the door, asking as anyone would.
  if (path === `/projects/${INVITED}/invitation/accept` && method === 'POST') invitationAnswer = 'accept';
  if (path === `/projects/${INVITED}/invitation/decline` && method === 'POST') { invitationAnswer = 'decline'; return { declined: true }; }
  if (path === `/projects/${INVITED}` || path === `/projects/${INVITED}/invitation/accept`) {
    const now = invitedNow();
    return now.is_member
      ? { ...now, description: null, invite_code: null, shows_private_shelf: false, boards: [], digs: [], papers: [], tags: [] }
      : { ...now, invitation: invitationWaits() ? { by: leo, at: hoursAgo(0.2) } : null };
  }
  // The keeper inviting someone by name, and taking an invitation back.
  if (path === `/projects/${PROJECT}/invitations` && method === 'POST') {
    const who = outsiders.find((u) => u.uuid === sent.user_uuid);
    if (who && !project.invitations.some((i) => i.user.uuid === who.uuid)) project.invitations = [...project.invitations, { user: who, invited_at: new Date().toISOString() }];
    return project;
  }
  const takenBack = path.match(new RegExp(`^/projects/${PROJECT}/invitations/([0-9a-f-]+)$`));
  if (takenBack && method === 'DELETE') {
    project.invitations = project.invitations.filter((i) => i.user.uuid !== takenBack[1]);
    return project;
  }
  // Leaving: the server stops sending what is inside the project.
  if (path === `/projects/${PROJECT}/members/${ME}` && method === 'DELETE') { left = true; return { message: 'Left the project' }; }
  if (path === `/projects/${PROJECT}` && left) return leftSummary();
  // The project I am not in, as its own page and as where an invitation
  // link lands; asking to join it is remembered for the rest of the visit.
  if (path === `/projects/${closed.uuid}`) return closed;
  if (path === `/projects/${closed.uuid}/ask` && method === 'POST') { closed.asked = true; return { asked: true }; }
  if (path === `/project-invites/${INVITE}` && method === 'POST') joined.asks = true;
  if (path === `/project-invites/${INVITE}`) return method === 'POST' ? { ...project, asks_preferences: joined.asks } : { ...closed, description: 'Which sensor for which seeing: Shack-Hartmann against pyramid, on sky and on the bench.' };
  // Any other code is of a link since revoked.
  if (path.startsWith('/project-invites/')) return null;
  // A keeper deleting the project: gone from the lists for the rest of
  // the visit, as the server has it.
  if (path === `/projects/${PROJECT}` && method === 'DELETE') { deleted = true; return { message: 'Project deleted' }; }
  if (path === `/projects/${PROJECT}` && method === 'GET' && holdsDropped.yes) {
    return { ...project, papers: [...papers, { ...papers[0], ...DROPPED, sha256: DROPPED_BYTES_SHA, added_by: me, added_at: daysAgo(2), is_new: false, in_my_nook: false, board_uuids: [] }] };
  }
  // Renamed by its keeper.
  if (path === `/projects/${PROJECT}` && method === 'PUT' && typeof sent.name === 'string') project.name = sent.name;
  if (path === `/projects/${PROJECT}` && method === 'PUT' && typeof sent.is_private === 'boolean') projectChoice.private = sent.is_private;
  if (path === `/projects/${PROJECT}`) return project;
  // A paper added from the nook or dropped on the page: the project with it
  // first, as the server answers. Nothing is kept, so each picture starts
  // from the same project.
  if (path === `/projects/${PROJECT}/papers` && method === 'POST') {
    const found = [...NOOK_ONLY, DROPPED].find((p) => p.sha256 === sent.paper_sha256);
    if (!found || papers.some((p) => p.sha256 === found.sha256)) return project;
    return { ...project, papers: [{ ...found, added_by: me, added_at: new Date().toISOString(), is_new: false, in_my_nook: true, board_uuids: [] }, ...papers] };
  }
  // The keeper answering an ask to join: let in, or quietly not now.
  const answered = path.match(new RegExp(`^/projects/${PROJECT}/asks/([0-9a-f-]+)/(accept|decline)$`));
  if (answered && method === 'POST') {
    const ask = project.asks.find((a) => a.user.uuid === answered[1]);
    project.asks = project.asks.filter((a) => a !== ask);
    if (ask && answered[2] === 'accept') project.members = [...project.members, { user: ask.user, is_keeper: false, joined_at: new Date().toISOString() }];
    return project;
  }
  // News read: the paper, board or dig is new no longer, for the visit.
  if (path === `/projects/${PROJECT}/reads` && method === 'POST') {
    const read = sent.kind === 'paper' ? papers.find((p) => p.sha256 === sent.item) : sent.kind === 'board' ? boards.find((b) => b.uuid === sent.item) : sent.kind === 'dig' ? digs.find((d) => d.uuid === sent.item) : null;
    if (read) Object.assign(read, { is_new: false }, sent.kind === 'dig' ? { unread: 0 } : {});
    if (sent.kind === 'thread') threadsSeen.add(sent.item);
    return { kind: sent.kind, item: sent.item, seen_at: sent.through };
  }
  if (path === `/projects/${PROJECT}/people`) {
    const asked = (search?.get('q') ?? '').toLowerCase();
    return asked ? outsiders.filter((u) => u.display_name.toLowerCase().includes(asked) && !project.invitations.some((i) => i.user.uuid === u.uuid)) : [];
  }
  // The member's own choices for the project, set in Manage.
  if (path === `/projects/${PROJECT}/membership` && method === 'PUT') {
    for (const key of ['shows_in_lounge', 'shows_in_nook', 'shows_private_shelf']) if (sent[key] !== undefined) { project[key] = Boolean(sent[key]); joined.asks = false; }
    return project;
  }
  // A dig written in the pictures: the member's own, kept for the visit.
  if (path === `/projects/${PROJECT}/digs` && method === 'POST') {
    const at = new Date().toISOString();
    const made = { uuid: `d9100000-0000-4000-8000-${String(digs.length).padStart(12, '0')}`, owner: me, is_mine: true, text: sent.text, subject: { key: sent.subject, kind: sent.subject.split(':')[0], label: 'A thing' }, post_count: 0, unread: 0, is_new: false, voices: [me], updated_at: at, created_at: at, last_post: { user: me, excerpt: sent.text, created_at: at } };
    const paperOf = Object.values(subject).find((x) => x.key === sent.subject);
    if (paperOf) made.subject = paperOf;
    else if (made.subject.kind === 'paper') made.subject.paper_sha256 = sent.subject.slice('paper:'.length);
    digs.push(made);
    return digOf(made.uuid);
  }
  // A paper's brief: every dig on the paper and in it, each whole.
  const briefed = method === 'GET' && path.match(new RegExp(`^/projects/${PROJECT}/papers/([0-9a-f]{64})/digs$`));
  if (briefed) return { digs: digs.filter((x) => x.subject.key === `paper:${briefed[1]}` || x.subject.paper_sha256 === briefed[1]).map((x) => digOf(x.uuid)) };
  if (path === `/projects/${PROJECT}/digs`) {
    const key = search.get('subject');
    const on = digs.filter((x) => x.subject.key === key);
    const mine = on.find((x) => x.is_mine)?.uuid ?? null;
    return { mine, digs: on, project: { uuid: PROJECT, name: project.name }, subject: on[0]?.subject ?? { key, kind: key.split(':')[0], label: 'A thing' } };
  }
  if (path === '/my/digs') return myDigs();
  if (path === '/digs' && method === 'GET') {
    const key = search.get('subject');
    const on = personal.filter((x) => x.subject.key === key && !(undug.yes && x.subject.kind === 'paper'));
    return { mine: on[0]?.uuid ?? null, digs: on.map((d) => ({ uuid: d.uuid, owner: me, is_mine: true, post_count: 0 })), project: null, subject: on[0]?.subject ?? { key, kind: key.split(':')[0], label: 'A thing' } };
  }
  const dig = path.match(/^\/digs\/([0-9a-f-]+)$/);
  if (dig) {
    const own = personal.find((d) => d.uuid === dig[1]);
    return own ? personalOf(own) : digOf(dig[1]);
  }
  // A project's board, as any member reads it: it is on the project.
  const projectBoardAsked = boards.find((b) => path === `/boards/${b.uuid}`);
  if (projectBoardAsked) {
    const onIt = papers.slice(0, 2);
    const items = onIt.map((p, i) => ({ uuid: `af00000${i}-0000-4000-8000-000000000001`, kind: 'excerpt', source_url: `https://papol.io/viewer/?pdf=${p.sha256}`, source_label: p.title, excerpt_text: null, content: null, x: 40 + i * 260, y: 60 + i * 40, width: 220, height: 140 }));
    return { ...projectBoardAsked, items, project: { uuid: PROJECT, name: summary.name }, digs: {}, staged_items: [], papers: onIt.map(({ sha256, title, authors, year }) => ({ sha256, title, authors, year })), groups: [], revision: 1, user_uuid: projectBoardAsked.owner.uuid, can_edit: true, created_at: daysAgo(9) };
  }
  const nookBoardAsked = NOOK_BOARDS.find((b) => path === `/boards/${b.uuid}`);
  if (nookBoardAsked) {
    const onIt = nookBoardAsked === NOOK_BOARDS[1] ? papers.slice(0, 2) : [];
    const items = onIt.map((p, i) => ({ uuid: `ae00000${i}-0000-4000-8000-000000000001`, kind: 'excerpt', source_url: `https://papol.io/viewer/?pdf=${p.sha256}`, source_label: p.title, excerpt_text: null, content: null, x: 40 + i * 260, y: 60 + i * 40, width: 220, height: 140 }));
    return { ...nookBoardAsked, items, project: null, digs: {}, staged_items: [], papers: onIt.map(({ sha256, title, authors, year }) => ({ sha256, title, authors, year })), groups: [], revision: 1, user_uuid: ME, created_at: daysAgo(9) };
  }
  if (path === `/users/${ME}/nook`) {
    return {
      user: me, shelves: [{ ...SHELF, board_count: 1 }, DRAWER].map((shelf) => ({ ...shelf, aids_auto: shelvesAsk.shelves.has(shelf.uuid) })), tags: TAGS,
      aids: { shelves_may_ask: shelvesAsk.yes, wanted: [] }, stats: { papers: 3, displayed: 3, notes: 4 },
      papers: papers.filter((p) => p.in_my_nook && !removedNow.has(p.sha256)).map((p, i) => ({
        ...listed(p, true), tags: [[TAGS[0]], [TAGS[0], TAGS[1]], [TAGS[2]]][i] ?? [],
        // In the project, and the survey in the reading group too.
        project_uuids: left ? [] : p.sha256 === P_SURVEY ? [PROJECT, other.uuid] : [PROJECT],
        effort: EFFORT[i] ? { seconds: EFFORT[i], last_at: hoursAgo(3 + i * 20) } : null,
      })).concat(NOOK_ONLY.filter((p) => !removedNow.has(p.sha256)).map((p, i) => ({
        ...listed(p, true),
        // The first of the member's own papers is the reading group's too.
        project_uuids: i === 0 ? [other.uuid] : [],
        // Read at a spread of ages, so the desk shows each step of how long
        // ago a paper was last read.
        effort: [{ seconds: 2400, last_at: daysAgo(5) }, { seconds: 900, last_at: daysAgo(18) }, { seconds: 3600, last_at: daysAgo(60) }, { seconds: 600, last_at: daysAgo(200) }][i] ?? null,
      }))),
      boards: NOOK_BOARDS,
      projects: [...(left ? [other] : [summary, other]), ...(invitationAnswer === 'accept' ? [invitedNow()] : [])],
      // What the project holds that the member does not keep, and its
      // boards, once they chose to have it listed here.
      project_papers: left || !listedInNook.yes ? [] : papers.filter((p) => !p.in_my_nook).map((p, i) => ({
        sha256: p.sha256, title: p.title, authors: p.authors, journal: p.journal, year: p.year,
        added_at: p.added_at, project_uuids: [PROJECT], effort: i ? null : { seconds: 1500, last_at: hoursAgo(30) },
      })),
      // Passing: what the member read without keeping it.
      unkept: THEIR_EXTRA.slice(0, 2).map((x, i) => ({
        sha256: x.sha256, title: x.title, authors: x.authors, journal: x.journal, year: x.year, since: daysAgo(x.days),
        effort: i ? null : { seconds: 1200, last_at: daysAgo(3) },
      })),
      project_boards: left || !listedInNook.yes ? [] : boards.map((b) => ({ uuid: b.uuid, name: b.name, item_count: b.item_count, updated_at: b.updated_at, project_uuid: PROJECT })),
    };
  }
  // Another member's nook, where their face leads: what they keep on
  // their public shelves, with their own takes, and their boards.
  const someone = [ana, ben, mia, ...outsiders].find((u) => path === `/users/${u.uuid}/nook`);
  if (someone) return theirNook(someone);
  if (path === '/papers/aided') return { sha256s: aidedNow.has('all') ? sent.sha256s ?? [] : [...aidedNow] };
  const aids = path.match(/^\/papers\/([0-9a-f]+)\/aids$/);
  if (aids) {
    if (method === 'POST') aidsAsked.sent.add(aids[1]);
    return aidsAsked.sent.has(aids[1]) ? { status: 'pending' } : { status: 'none', can_prepare: true };
  }
  if (path === '/papers') return papers.map((p) => listed(p));
  // A paper added to the nook from its row (PaperQuick.jsx): the paper, as
  // the server answers. Nothing is kept; the row says it was added.
  const taken = path.match(/^\/papers\/([0-9a-f]+)\/add-to-nook$/);
  if (taken && method === 'POST') return listed(papers.find((p) => p.sha256.startsWith(taken[1])) ?? papers[0]);
  const one = path.match(/^\/papers\/([0-9a-f]+)$/);
  if (one) {
    const found = [...papers, ...NOOK_ONLY].find((p) => p.sha256.startsWith(one[1])) ?? papers[1];
    const mine = (found.in_my_nook ?? true) && !removedNow.has(found.sha256);
    // The paper's tags are those its row in the nook shows.
    const tagged = [[TAGS[0]], [TAGS[0], TAGS[1]], [TAGS[2]]][papers.filter((p) => p.in_my_nook).indexOf(found)] ?? [];
    return { ...listed(found, mine), tags: mine ? tagged : [], in_nook: mine, also_read_by: found.users.filter((u) => u.user.uuid !== ME).map((u) => ({ ...u, fondness: u.fondness ?? null, is_author: false, tags: [] })), boards: [], projects: [], sharable_uuid: shared.yes ? 'ac000000-0000-4000-8000-0000000000aa' : null };
  }
  // A paper's time, from its Effort in the nook: two sittings a day apart.
  const time = path.match(/^\/activity\/paper\/([0-9a-f]+)$/);
  if (time) {
    const at = (h, m) => new Date(Date.now() - h * 3_600_000 + m * 60_000).toISOString();
    return { sha256: time[1], seconds: 7500, first_at: at(28, 0), last_at: at(3, 0), spans: [
      { kind: 'paper', subject: time[1], started_at: at(28, 0), ended_at: at(28, 75), seconds: 4500 },
      { kind: 'paper', subject: time[1], started_at: at(4, 10), ended_at: at(4, 60), seconds: 3000 },
    ] };
  }
  // The member's week of reading, on their own page: a sitting or two a
  // day on the fixture papers, the same every time.
  if (path.startsWith('/activity')) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const spans = [];
    for (let back = 6; back >= 0; back -= 1) {
      [[9.5, 70], [14, 45 + back * 5]].forEach(([hour, minutes], i) => {
        const start = new Date(today.getTime() - back * 86_400_000 + hour * 3_600_000);
        const end = new Date(Math.min(start.getTime() + minutes * 60_000, Date.now()));
        if (end <= start) return;
        const subject = papers[(back + i) % papers.length].sha256;
        spans.push({ kind: 'paper', subject, started_at: start.toISOString(), ended_at: end.toISOString(), seconds: Math.round((end - start) / 1000) });
      });
    }
    return { spans, papers: Object.fromEntries(papers.map((p) => [p.sha256, { title: p.title, in_nook: true }])), first_at: spans[0]?.started_at ?? null };
  }
  // An author's own copy dropped (uploadReads.as = 'published'): it prints
  // no identifier, and the reading finds its published version by its
  // title and authors.
  if (uploadReads.as === 'published') {
    if (path === '/papers/lookup') return null;
    if (path === '/papers/uploaded') return { job: 'published-reading', file_path: `${'f'.repeat(64)}.pdf`, sha256: 'f'.repeat(64) };
    if (path === '/jobs/published-reading') return { status: 'done', result: PUBLISHED_READING };
  }
  // A PDF dropped on the window: stored at once, and known to the indexes.
  if (path === '/files/upload-address') return { stored: true, file_path: `${'f'.repeat(64)}.pdf` };
  if (path === '/papers/lookup') return { doi: '10.48550/arXiv.1706.03762', title: 'Attention Is All You Need', authors: '["Ashish Vaswani","Noam Shazeer","Niki Parmar"]', journal: 'NeurIPS', year: 2017 };
  if (path === '/papers/uploaded') return { job: null, file_path: `${'f'.repeat(64)}.pdf`, sha256: 'f'.repeat(64) };
  // The member's paper tags: their own list, never offered when "#" is typed in a dig.
  if (path === '/tags') return ['control', 'to cite', 'wavefront'].map((name, at) => ({ uuid: `ad00000${at}-0000-4000-8000-000000000001`, name }));
  if (path === '/boards') return [];
  if (path === '/users') return [me, ana, ben, mia].map((u) => ({ ...u, paper_count: 2 }));
  if (path === '/shelves') return [SHELF, DRAWER];
  if (path.startsWith('/client-requirements') || path.startsWith('/compat')) return { ok: true };
  return method === 'GET' ? {} : { ok: true };
}

// How a dropped PDF is read: 'known' (its arXiv id, known to the
// indexes) or 'published' (an author's copy, matched to its published
// version). A picture sets it before it loads its page.
export const uploadReads = { as: 'known' };
const CEPTRE_AUTHORS = '["Chris Martens","Alexander Card","Henry Crain","Asha Khatri"]';
const PUBLISHED_READING = {
  doi: '10.1109/tg.2023.3292982', title: 'Modeling Game Mechanics With Ceptre', authors: CEPTRE_AUTHORS, journal: 'IEEE Transactions on Games', year: 2024,
  file_path: `${'f'.repeat(64)}.pdf`,
  as_printed: { doi: null, title: 'Modeling Game Mechanics with Ceptre', authors: CEPTRE_AUTHORS, journal: null, year: null },
};

// Paths the pretend server leaves unanswered, so a picture can show a
// page while it waits for them. A path ending in * holds every path under it.
export const held = new Set();
const isHeld = (path) => [...held].some((each) => (each.endsWith('*') ? path.startsWith(each.slice(0, -1)) : each === path));

function projectFixture(server) {
  // Every paper's PDF is the one fixture: a dig on a clip or on ink shows
  // the piece of its page it covers.
  server.middlewares.use('/uploads/papers', (req, res) => {
    res.setHeader('Content-Type', 'application/pdf');
    createReadStream(new URL('./attention.pdf', import.meta.url)).pipe(res);
  });
  server.middlewares.use('/api', (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (isHeld(url.pathname)) return;
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      let sent = {};
      try { sent = raw ? JSON.parse(raw) : {}; } catch { sent = {}; }
      const body = answer(req.method, url.pathname, url.searchParams, sent);
      res.setHeader('Content-Type', 'application/json');
      res.statusCode = body === null ? 404 : 200;
      res.end(JSON.stringify(body ?? { error: 'Not found' }));
    });
  });
}

// The tab is a member's before the app loads (or, where the address says
// ?visitor=1, nobody's): a token where the app keeps
// it, no Mac banner, and the Lounge's tip already seen unless the address
// asks for it (?tip=lounge), and likewise the tip on the way back to the
// nook (?tip=nook) and the tip on the way back from a jacket (?tip=jacket),
// and Announcements already opened unless it is to wear its dot
// (?tip=announcements).
const signIn = () => ({
  name: 'project-fixture-sign-in',
  transformIndexHtml: (html) => html.replace('<head>', `<head><script>
    if (location.search.includes('visitor=1')) localStorage.removeItem('papol_token');
    else localStorage.setItem('papol_token', 'fixture');
    localStorage.setItem('papol.macosDownloadBannerDismissed', '1');
    if (location.search.includes('tip=lounge')) localStorage.removeItem('papol_learn_lounge');
    else localStorage.setItem('papol_learn_lounge', 'seen');
    if (location.search.includes('tip=nook')) localStorage.removeItem('papol_learn_nook_way');
    else localStorage.setItem('papol_learn_nook_way', 'seen');
    if (location.search.includes('tip=jacket')) localStorage.removeItem('papol_learn_jacket_way');
    else localStorage.setItem('papol_learn_jacket_way', 'seen');
    if (location.search.includes('tip=announcements')) localStorage.removeItem('papol_learn_announcements');
    else localStorage.setItem('papol_learn_announcements', 'seen');
    ${HINTS_IN_STORAGE}
  </script>`),
});

// A Vite server for the frontend with the project on it, not yet listening.
export function projectServer() {
  return createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { host: '127.0.0.1', port: 0 },
    plugins: [signIn(), { name: 'project-fixture', configureServer: projectFixture }],
  });
}

// The open accounts and the projects, as the admin page's Aids lists them,
// and which of them the admin has chosen.
const account = (n, name, email, affiliation) => ({ uuid: `ad000000-0000-4000-8000-00000000000${n}`, display_name: name, email, affiliation, avatar_path: null });
const ADMIN_ACCOUNTS = [
  account(1, 'Dana Okafor', 'dana@example.org', 'Leiden Observatory'),
  account(2, 'Mirela Costa', 'mirela@example.org', 'University of Porto'),
  account(3, 'Tomás Rey', 'tomas@example.org', null),
  account(4, 'Ingrid Solheim', 'ingrid@example.org', 'NTNU'),
  account(5, 'Kwame Mensah', 'kwame@example.org', 'University of Ghana'),
];
const ADMIN_PROJECTS = [
  { uuid: 'ad000000-0000-4000-8000-0000000000a1', name: 'Jazz Age short stories', keeper: 'Mirela Costa', members: 6, papers: 14 },
  { uuid: 'ad000000-0000-4000-8000-0000000000a2', name: 'Loop dynamics', keeper: 'Dana Okafor', members: 3, papers: 22 },
  { uuid: 'ad000000-0000-4000-8000-0000000000a3', name: 'Reading group, spring', keeper: 'Ingrid Solheim', members: 9, papers: 7 },
];
const aidsChosen = new Set([ADMIN_ACCOUNTS[1].uuid, ADMIN_ACCOUNTS[3].uuid, ADMIN_PROJECTS[0].uuid]);
// The chosen projects that have aids prepared for every paper put in them.
const aidsAuto = new Set();

// The Lounge's email as the admin page lists it before its run.
const LOUNGE_EMAIL = {
  "id": "lounge:a1b2c3d4-0000-4000-8000-000000000001",
  "to": "dana@example.org",
  "name": "Dana Okafor",
  "kind": "lounge_activity",
  "subject": "New in the Lounge",
  "body": "Hi Dana,\n\nNew from your friends:\n\nCong Ma added Information flow inference for ML.\n  https://papol.io/paper/2e922411787ef3f4dd3b80bd3bfcfbe3\n\nGrace Hopper added Attention at depth: “Worth a second read”\n  https://papol.io/paper/dddddddddddddddddddddddddddddddd\n\nThread: Split a poster session?\n  Alan replied: “Yes, the call is out”\n  https://papol.io/thread/e2b2c3d4-0000-4000-8000-000000000078\n\nSee more in the Lounge: https://papol.io/lounge\n\n— Papol\n\nChange your email preference in your profile: https://papol.io/profile",
  "since": "2026-12-10T08:00:00.000Z",
  "state": "daily",
  "at": "2026-12-12T01:00:00.000Z",
  "html": "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"></head><body style=\"margin:0;padding:16px;\"><div style=\"max-width:640px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222222;\"><p style=\"margin:0 0 12px;\">Hi Dana,</p><p style=\"margin:0 0 12px;\">New from your friends:</p><p style=\"margin:0 0 12px;\">Cong Ma added <a href=\"https://papol.io/paper/2e922411787ef3f4dd3b80bd3bfcfbe3\" style=\"color:#1a5fb4;\">Information flow inference for ML</a>.</p><p style=\"margin:0 0 12px;\">Grace Hopper added <a href=\"https://papol.io/paper/dddddddddddddddddddddddddddddddd\" style=\"color:#1a5fb4;\">Attention at depth</a>: <span style=\"color:#555555;\">“Worth a second read”</span></p><p style=\"margin:0 0 12px;\"><span style=\"color:#555555;\">Thread:</span> <strong><a href=\"https://papol.io/thread/e2b2c3d4-0000-4000-8000-000000000078\" style=\"color:#1a5fb4;\">Split a poster session?</a></strong><br>Alan replied: <span style=\"color:#555555;\">“Yes, the call is out”</span></p><p style=\"margin:0 0 12px;\">See more in the <a href=\"https://papol.io/lounge\" style=\"color:#1a5fb4;\">Lounge</a>.</p><p style=\"margin:0 0 12px;\">— Papol</p><hr style=\"border:0;border-top:1px solid #dddddd;margin:20px 0;\"><p style=\"margin:0 0 12px;font-size:13px;color:#666666;\">Change your email preference in your <a href=\"https://papol.io/profile\" style=\"color:#1a5fb4;\">profile</a>.</p></div></body></html>"
};
