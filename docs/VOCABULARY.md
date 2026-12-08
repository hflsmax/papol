# Papol vocabulary

The words Papol uses for its own parts, and what each one means. One word
names one thing, and it is the same word in prose, in labels and in code.

Every term is spoken in three registers: **product** is the word
`USER_STORIES.md` and the UI say to a user; **code** is the identifier in the
source; **store** is the table or column. Where code or store carries an
identifier of its own, the notes column gives it.

---

## 1. People and places

| Term | Meaning | Notes |
| --- | --- | --- |
| **User** | Someone with a Papol account. Papol has one kind of person and one noun for them. | `User`, `users`. |
| **Visitor** | A user who is not signed in. | Sees the home page, a sharable and the sign-in pages; the community's pages ask them to sign in. |
| **Nook** | One user's public reading corner: their copies, shelves, boards and tags. | `Nook.jsx`, `getNook()`, `GET /api/users/<uuid>/nook`, `route.page === 'nook'` at `/u/<uuid>`. |
| **Shelf** | One of a user's homes for papers, each **public** or **private**. *The shelf says whether a copy is on display at all; of a copy on display, each of its thought and summary says for itself.* | `shelves.is_public`. A copy is on display when its shelf is public; the toggle in `NookManager.jsx` reads Public / Private. The fields' own say is `copies.thought_public`, `summary_public`, turned by the chip beside each on the jacket (`VisibilityChip.jsx`). |
| **Passing** | Read but not kept: the user's copies that are not in their nook. A copy begins, not kept, the first time they read a paper or write on it (an anchor, ink, a clip or a dig); adding the paper keeps that copy and gives it a shelf, and taking it out removes it, which lists it here again. Its user's alone, read in their nook. A copy not kept is on no shelf and is counted by nothing that asks about the nook. | `copies.kept` (migration 0049), `holdPaper()`, `copyOf()` (kept only), `unkept` in `GET /api/users/<uuid>/nook`, `/passing`, `NookDesk.jsx` |
| **Digs** (the place) | Every dig the user wrote, on a paper, a mark or a card, in one list in their nook, newest first, narrowed by the dig tags in them and by words. Only their own digs; a row opens the dig where it lives. On the web and in Papol for Mac (online). | `GET /api/my/digs` (`routes/digs.ts`), `/digs`, `DigsPlace.jsx`, the `digs` listing (`desktopListings.js`, `DesktopDesk.jsx`) |
| **Friend** | A user I asked, or who asked me, and the other accepted. Always mutual. The third audience, between everyone and a project: a friend reads and posts in my digs on papers I keep on a public shelf, and on papers I never put on any shelf. | `friendships` (one row per pair; `state` is `asked`, `declined`, `dropped` or `friends`), `routes/friends.ts`, `friendSees()`, `writingShown()`, `FriendButton.jsx`. Nobody but me sees who my friends are. |
| **Request** | One user asking another to be friends. Answered **Accept** or **Not now**; unanswered it waits. Not now is quiet: the asker is never told. | `POST /api/friends/<uuid>`, `/accept`, `/decline`. A notification of kind `friend_request`. |
| **Suggestion** | Someone Papol names as worth asking to be friends. In the Lounge, under *People you may know*, it is anyone, drawn afresh by weighted lot on each load (a friend of a friend or a project-mate likelier than a stranger). Shown in the Lounge alone: no email names them. Never kept: read off users, projects and friendships each time. | `routes/suggestions.ts` (`suggestionsFor`; `anyone` is the Lounge's draw, `weightOf`, `lotOf`), `GET /api/friends/suggestions`, `DELETE /api/friends/suggestions/<uuid>` (Not interested). `friend_suggestions` keeps `hidden_at` (`mailed_at` is left from the email Papol once sent of them). |
| **Email kind** | One of the sorts of email Papol sends: password reset, announcement, friend request, Lounge activity, activity in threads the reader is in (`thread_activity`: a reply in a thread they started, replied in or set an emoji in, a mention, a post in a dig they are in), feedback report. A kind is either always sent or sent as often as its recipient chose in the *Email* block of Preferences: immediately, every day, every week or never. | `cloudflare/src/emails.ts` is the one list. `email_preferences` keeps what a user changed, a row a kind (migration 0064); `emails` on `GET /api/auth/me` and `PUT /api/auth/profile` reads and sets it. `queueEmail` takes the kind: it sends now, holds the email in `email_held` for the `send_digests` job (`jobs/digests.ts`, the daily cron for the day's, the Sunday evening one for the week's), or does nothing. |
| **Lounge** | The page of my friends' news, a paper to a row. It is made from my friends and nobody else. It took the place of the *Bazaar*, and with the friends' news the *Library*, the list of every paper and person, went too: both have left the vocabulary. Other people's papers are found here, on a nook, on a jacket's "also read by", or by a link; people are found with the Lounge's **Find**. | `Room.jsx`, `GET /api/room`, `route.page === 'room'` at `/lounge` (`/bazaar` still leads there). The list of every paper (`GET /api/papers`) stays, unshown: a folder's review asks it what Papol already holds. |
| **Thread** | Something a user sent to the Lounge from a paper: words they selected (or a clip, as a picture), the place it came from, and their own words if they wrote any. Or started in the Lounge itself, from no paper: words, and pictures and files attached (`thread_files`, `ThreadComposer.jsx`). Free talk: no phase, no votes. Seen by its **starter** and the starter's friends, who **reply**; it shows in the Lounge alone and marks nothing on the paper. Its starter **rewords** their own words (never the passage, the place or the files), which is not news. Not a **dig** (§7), which is one person's writing kept on a thing. | `threads`, `routes/threads.ts`, `POST /api/threads`, `PUT /api/threads/<uuid>` (`words`; `edited_at`), `seesThread()`; a row of kind `thread` on `GET /api/room`, `ThreadRow` in `Room.jsx`. Sent from the viewer's send sheet (`source.threads.start`, `LOUNGE`). The place is kept as the viewer writes it in its address (`page`, `y`, `mark` or `box`; `threadPlacePath()`); a clip's picture is kept by its digest where board files are. A link in what was said has a **link preview**: what its page says of itself, read once by the Worker and kept by the link (`link_previews`, `linkPreview.ts`, `GET /api/threads/<uuid>/link-previews`, `LinkCards` in `ThreadJacket.jsx`), its picture kept as a board file is. Not synchronized. |
| **Reply** | One piece of writing under a thread, by anyone who sees it. Reworded and taken back by its writer alone; the thread stays. Not a **post** (§7), which is in a dig. | `thread_replies` (`edited_at`), `POST /api/threads/<uuid>/replies`, `PUT` and `DELETE /api/thread-replies/<uuid>`. |
| **Reaction** | An emoji a user sets on something said: a thread, a reply in one, a dig, or a post in one. Not a reply: a chip under what it is on, with how many set it. Seen by exactly who sees the thread or the dig, any of whom sets their own and takes back only their own; each emoji once per person per thing. Told one way only: a line in the inbox of whoever wrote the thing (kind `reaction`), gone if the emoji is taken back unread, and none for one's own words. Otherwise nothing said: not news, no dot, no email, and counted as no reply and no post. Whoever set one is in the thread or the dig as whoever replied is: told of what is said there next (`tellThread`, the posts route of `routes/digs.ts`). | Kept in tables of its own, by what holds it: `thread_reactions` (`thread_uuid`, and `reply_uuid` when it is on a reply) and `dig_reactions` (`dig_uuid`, `post_uuid`), each going with what it is on by the schema's cascade and naming the inbox line it wrote (`notification_uuid`; migration 0062). `routes/reactions.ts`, `PUT` and `DELETE /api/reactions/<thread\|reply\|dig\|post>/<uuid>`, `reactionsIn()`; `reactions` on a thread, a reply, a dig and a post. Any one emoji is a reaction (the server asks only that it is one, `\p{RGI_Emoji}`). The common ones offered first are `config/reactions.json`; every emoji, behind More, is `config/emoji.json`, fetched when More is first pressed (`shared/allEmojis.js`). `shared/ui/Reactions.jsx` (`ReactionAdd`, `ReactionChips`, `ReactionTally`). |
| **Mention** | Someone named in what is said in a thread or in a post in a dig, "@Ana Reyes" in the words: written by typing *@* and picking, a link to their nook once said. In a thread, only a friend of the writer who sees the thread is named; in a dig, only someone who sees the dig and is a friend of the writer or in a project with them that holds it. Each is told once: by the gold dot on the Lounge's row when the words are news there, else by a line in their inbox (`loungeMarks`, `routes/friends.ts`), and by email (the `thread_activity` email kind). The words keep the name as written, and the row beside them says who it is. | `thread_mentions`, `dig_mentions`, `routes/threads.ts`, `routes/digs.ts`, `shared/mentions.js`, `ui/MentionPicker.jsx` |
| **Dig tag** | A "#word" its writer typed anywhere in a dig's own words. The words are the only record: nothing keeps a dig's tags apart from them, and the tags are read from the words wherever they are needed. A tag is its writer's alone: tinted and pressable for them (it opens Digs narrowed to it), plain words for anyone else who reads the dig. Offered when *#* is typed in the box a dig is written or reworded in, never in a reply, a post or a thread. One tag whatever its case and whether its words are joined by "-" or "_". Separate from paper tags: each has its own list, suggestions and filter, and a dig tag and a paper tag of the same name are two tags. | `shared/digTags.js`, `ui/DigTagPicker.jsx`, `ui/Markdown.jsx` (`tagHref`), `ui/MarkdownField.jsx` (`tags`) |
| **News** | Something a user did that I am allowed to see, shown under its paper in the Lounge (a thread, or a reply in one, is news too); in a project, what is new since I last looked. The gold dot is its one sign. | Derived on read from copies, digs, boards, projects and friendships over four weeks; `copy_news` keeps when a thought last changed. `users.room_seen_at`. The email of it is the `lounge_news` job (`jobs/lounge.ts`), queued by the daily cron, or the Sunday evening one for those who chose every week and made from the same rows; the `lounge_activity` email kind, set in Preferences, says how often, and `users.lounge_mailed_at` where the next starts. |
| **Admin** | A user who can see feedback, settings and the tables page. | |

## 2. Works

| Term | Meaning | Notes |
| --- | --- | --- |
| **Paper** | One PDF and what is known about it, **keyed by the content hash** of that file. One row, shared by every user who holds it, and **owned by none of them**. | `papers`, primary key `sha256`. Metadata and "also read by" hang off the paper, never off a copy. Nothing in the code asks whose a paper is. Two PDFs of the same work — a preprint and the published version — are two papers, even when they print the same DOI. |
| **DOI** | A paper's DOI, stored bare: `10.1000/xyz`, without `https://doi.org/`. The server strips the resolver prefix from whatever it is given, so the link is built on the way out. | `papers.doi`; `bare_doi()` in `schemas.py`. |
| **Copy** | One user's holding of one paper: shelf, summary, thought, tags. **The only thing here a user owns.** A copy is **kept** when the paper is in their nook; one not kept is a paper they only read or wrote on (see Passing). | `copies`, `Copy`. A paper payload carries `copy_uuid` and `is_public` for the viewer's own copy. Everything private in Papol hangs off a copy. |
| **Jacket** | A work's one screen: what is known about it, and the way in. A paper's is at `/paper/<name>`, a board's at `/board/<uuid>`, a thread's at `/thread/<uuid>`. | `PaperJacket.jsx`, `BoardJacket.jsx`, `ThreadJacket.jsx`, `jacketOrigin.js`, `.paper-jacket`; `route.page` is `paper`, `board` or `thread`. A thread's jacket always steps back to the Lounge, so `jacketOrigin.js` does not remember where it was opened from. A jacket is a place in a surface (§9), not the application that opens the work. On the desktop it sits in the Desk window while the work opens in a document window of its own. |
| **Page** | One sheet of a PDF. | `annotations.page`, `data-page`, `.pdf-page`, "page 7" in the Navigator. `route.page` is the frontend router's index of screens (`home`, `signin`, `paper`, `board`, `nook`…), not a work's page. |
| **Summary** | My prose about a paper. **Private** unless I make it public. | `copies.summary`, `copies.summary_public`. Only its own user writes it. |
| **Thought** | Why I keep the paper, in a line: what led me to put it in my nook. Shown on my chip wherever I appear beside the paper. **Public** unless I make it private. | `copies.thought`, `copies.thought_public`, labelled "Why it matters". |
| **Tag** | A user's own label, applied to their copies. | `tags`, joined by `copy_tags`. A copy's tags are always private, as is the list of a user's tags. `copies.tags_public` is still stored and synced, and nothing reads it. |
| **Pinned paper** | A paper its user pinned to the top of their own nook: it leads every list of their papers there (all of them, a shelf's, a tag's), newest first among the pinned. Pinning is the user's say about their copy, so it is kept on the copy and synchronized with it. Theirs alone: a visitor's view of the nook keeps its order. Not the **pin** an anchor is drawn as (§3). | `copies.pinned`, client-writable; `pinned` on a paper payload for the viewer's own copy, false on another's nook. `PUT /api/papers/<name>` with `pinned`. `PinButton.jsx` on the nook's rows and the jacket; `pinnedFirst()`. |
| **Folder** | PDFs an agent gathered into one directory, dropped into Papol and brought in after one review of the batch. | `FolderImport.jsx`, `agentFolder.js`. Client-side only: each PDF goes up and is saved as one upload would be. |
| **Manifest** | The `papol.json` beside a folder's PDFs: for each work its file, identifier, title and the agent's note. It describes papers and never where they go; shelf and tags are the user's, picked in the review. | Format 1, described at `/agent-folder.txt` (`frontend/public/agent-folder.txt`), which the prompt shown for the agent points to. `parseManifest()`. |

### Activity

| Term | Meaning | Notes |
| --- | --- | --- |
| **Activity** | The time a user spends reading a paper in the viewer. Boards are not recorded. One rule: time runs from one **use** (a scroll, key or pointer in its window while in front, or bringing the window back) to the next, and a pause between two uses counts if it is ten minutes or less (`gap_ms`) and was not spent on another paper in Papol. Nothing after the last use counts. Theirs alone: nobody else sees any of it. | `activity`, `shared/activity.js`, `POST`/`GET /api/activity`, `ActivityPanel.jsx` on the profile page. Not synchronized: the desktop sends it as the browser does. |
| **Span** | One stretch of reading: the paper's sha256 (`subject`; `kind` is always `reading`), when it started and ended, and the seconds in it that counted. At most half an hour. | Named by the window that saw it and sent again as it grows; the server keeps the longest. Kept in the browser's **outbox** (`papol.activity.span.*`) until sent. |
| **Effort** | A user's total reading of one paper, shown on its author line in their own nook: a clock and the time on a pill tinted by its **effort level**, one of five at fixed marks (under 30 min, 30 min–2 h, 2–5 h, 5–10 h, 10 h or more). It opens the paper's time — the level's key, its last twelve weeks and latest days. | `effort` on the nook's paper entries, null for anyone but the nook's user; `GET /api/activity/<kind>/<subject>`; `EffortPop.jsx`; `effortLevel()`, `EFFORT_MARKS`. Boards carry none on the nook. |

## 3. Annotations

Everything a user leaves on a PDF. One table, `annotations`, three kinds that
differ in geometry, not in nature: each belongs to one user, sits on one
paper, and is private until that user shares a reading.

| Term | Meaning | Notes |
| --- | --- | --- |
| **Annotation** | The umbrella over the three kinds. None holds words: what anyone writes about one is a **dig** on it (§7). | `annotations.kind` is `anchor`, `ink` or `clip`. One noun in all three registers. |
| **Anchor** | A place on a page, as a PDF-space fraction. Typed: `point` today; `rect`, `polygon` and `quote` can join without a migration. Writing at an anchor is digging it: dropped, its dig opens to be written beside the anchor, where it was placed, whether or not the margin is shown, and so does the dig of ink or a clip from its spade. Once written, the dig stays where it was written. | `kind = 'anchor'`, `anchor` in `cloudflare/src/validate.ts`. Drawn as a **pin** on the page and a mark on the Navigator. "Anchor" is the datum; "pin" is the thing on screen. There is no *note*. |
| **Ink** | A stroke drawn over the page, in one of five colours and four widths. Ink is the noun; **paint** is the verb. Picking ink that has a dig brings the dig up with its bar, beside the ink where it was pressed, alone or with a project on; the margin opens a dig only when a face there is pressed. **Paint**, on the selected-text bar, paints the selected words and picks the new ink out with its bar (`paintSelection`). **Dig**, on the selected-text bar, paints the selected words and opens the new ink's dig beside it (`digSelection`). | `kind = 'ink'`, `InkPoint`, `INK_COLORS`, `selectionInk.js`, `paintText.js`; labels say "Paint selected text", "Dig selected text", "Remove paint". |
| **Stroke group** | Several stored strokes that are one annotation: text painted across lines is drawn as separate paths and picked up and erased as one. | `annotations.group_uuid`. Not a board group (§5). |
| **Clip** | A movable view of one rectangle of the page. The rectangle it shows is its **frame**. | `kind = 'clip'`; `ClipRect` is the source rectangle, `ClipFrame` where it sits. |
| **Telescope** | A named rule brought to where the text cites it: the name is a link; while the pointer rests on it the rule shows under the line at its printed size, a press leads to the rule, Cmd-click (Ctrl-click) keeps that view as a clip, and the shown rule dragged is kept where it is let go, as a clip locked to the page. Cmd-click (Ctrl-click) keeps a clip of anything else a link names with a box too (a figure, a table, an algorithm, a footnote, a statement), made smaller where it would take more than two fifths of the page's height; only a rule or a term shows while the pointer rests on its name. A name more than one rule goes by shows each of them, one under another, tagged with its page; printed in a colour one of them alone is labelled in, it shows that one only. Telescope is the noun; **to telescope** a rule is the act. | `telescope` in `viewer/src/App.jsx` and `PdfPage.jsx`, `telescopeFrame` in `viewer/src/telescope.js`, `.paper-clip.telescope`; the rule itself stays a **rule** (`spot.kind = 'rule'`, the analyzer's `rule.*` stage). |
| **Defined term** | Words a user selected in a paper they keep and pointed at one of its definitions (**Define**, on the selected-text bar). Wherever the paper prints them, they are a link to that definition, telescoped as a rule is. Theirs alone. Not an annotation: it sits on no page, and is not part of a reading. | `defined_terms` (one row per user, paper and term; the definition as its page and box, screen-space fractions, and the name the paper gives it), `cloudflare/src/routes/terms.ts`, `GET`/`POST /api/papers/<name>/terms`, `DELETE /api/terms/<uuid>`; `viewer/src/definedTerms.js`, `spot.kind = 'term'`. Not synchronized: asked for when the paper opens. Listed and removed under the viewer's gear. |
| **Reading aids** | For now only an admin has them prepared: where a paper has none, any other reader is told `off` and is shown the button greyed out with a note that the feature is under test. Aids already kept are anyone's to read. Help for a reader who does not share the cultural and historical background a text takes for granted (a story of another time or country, an essay, a memoir): its unfamiliar words and references, and the customs and history its sentences lean on, written once for a paper by Claude and laid over its pages: **glosses**, **context cards** and who each **character** is. A signed-in reader asks for them under the viewer's gear (**Prepare aids**); from then on every reader of that paper has them. Which kinds show is the reader's choice, each of the three on or off on its own in the gear (*Glosses*, *Contexts*, *Characters*), kept on the device; all three until they choose. Not an annotation, and nobody's own. | `cloudflare/src/papers/aids.ts` (the `reading_aids` job; `uploads/<sha256>.aids.v<version>.json` in R2), `GET`/`POST /api/papers/<name>/aids`, the `ANTHROPIC_API_KEY` secret, `reading_aids` in `config/app_limits.json`; `viewer/src/readingAids.js`, `viewer/src/ReadingAids.jsx`; `localStorage` `papol_reading_aid_kinds` (`aidKinds`, `showAidKind`; `papol_reading_aids`, the choice when it was one of three levels, is read where the newer is not kept). |
| **Gloss** | A word or short phrase with a faint dotted underline. Pointing at it, tapping it, or pressing Enter on it shows a note of one or two plain sentences beside it, over the page. One note at a time. | `glosses` in the aids file (`page`, `phrase`, `note`, and `within`, the words around the phrase when its page prints it more than once); `AidLayer` in `viewer/src/ReadingAids.jsx`. |
| **Context card** | The explanation of a custom or piece of background a passage leans on. The phrase is tinted; pressing it opens the card right under the line the phrase ends on, the rest of the page moving down, and pressing it again, pressing anywhere else outside the card, or Escape closes it. A title, two or three paragraphs, and nothing else. One card open at a time. A background is explained once: a card is opened from one place, the first passage that leans on it; a later passage that leans on the same background is not tinted, and no second card says it again (a word there that still needs a note has a gloss). | `cards` in the aids file (`id`, `title`, `body`, and `page` and `phrase`, its one place); `ContextCard` and `AidedPage` in `viewer/src/ReadingAids.jsx`. |
| **Character** | Someone a text with reading aids follows, and who they are: a name, the forms of it the text prints for them alone, and two or three sentences that give away nothing of what happens later. Nothing marks a name on the page; a press on any printing of it shows the note a gloss shows, headed by the name. The viewer finds the names itself, each as a word of its own and with its capital, the longer form first, and never inside a gloss or a context's phrase. Shown or not on its own, as glosses and context cards are. | `characters` in the aids file (`id`, `name`, `names`, `who`); `findNames` and `people` of `pageAids` in `viewer/src/readingAids.js`; the `person` marks of `AidLayer`. |
| **Story map** | The shape of a text that tells a story, drawn over its pages seen small: the **parts** it is told in, each from the words it begins on to where the next begins, the few **turning points** it changes direction on, and where each character comes in. Written with the rest of a paper's reading aids; a part and a turning point are each a title, one sentence that does not say how things come out, and a page and a phrase that page prints. Opened from the gear's *Story map*, which is listed with the aids from the start and answers only where the kept aids divide the story into two parts or more. Everything on it is a place: a press goes there. Not a kind of aid shown on the pages or not, so it is not among the three the reader ticks. | `structure` in the aids file (`parts`, `turns`: `title`, `note`, `page`, `phrase`) and `page` on each of `characters`; `parts_max`, `turns_max` in `reading_aids` of `config/app_limits.json`; `viewer/src/storyMap.js` (`storyPlaces`, `partBands`), `viewer/src/StoryMap.jsx`. |
| **Reading** | One user's annotations on one paper, taken together. The unit a rich sharable carries. | Named, not copied: move a clip and everyone holding the link sees it moved. |
| **PDF-space fraction** | A coordinate as a fraction of the page with origin bottom-left and y up, as PDF measures. The convention of anchors, ink points and clip rectangles. | `Anchor`, `InkPoint`, `ClipRect`. |
| **Screen-space fraction** | A coordinate as a fraction of the page with origin top-left and y down. The convention of citation boxes, link boxes and backlink bands. | `Citation`, `DocumentLinkOut`, `references.js`. A `y` that crosses between the two conventions changes name when it changes convention. |
| **Page units** | PDF points from the top-left, inside the viewer's text-layer geometry. Neither fraction. | `PdfPage.jsx`. |

All annotation geometry is fractions of the page, so zoom, DPI and screen
size never enter it.

## 4. Apparatus

What the PDF itself says.

| Term | Meaning | Notes |
| --- | --- | --- |
| **Analyzer** | The rules that read a paper's sections, bibliography, citations, links and title block (`analyzer/src/rules/`). | Run in the browser: the viewer on each paper it opens, the upload form on the title block. Nothing runs on a server. |
| **Reference** | One work cited by a paper, as printed. | `ReferenceOut`. `raw` is the line exactly as the author printed it: what a search matches, and what is shown when nothing matches. |
| **Citation** | One in-text marker — the "[12]" a user clicks — whole: every work it names, and its boxes, one for each line it is printed on, as screen-space fractions. | `Citation` in `cloudflare/src/papers/reading.ts`, read in the browser and kept on the device. "[3, 5]" is one citation of two works, whose card steps between them; "Matsuda et al. 2007" broken over a line is one citation with two boxes. `inferred` marks one matched only by reading its number: a guess, shown as one. |
| **Link** | An analyzed cross-reference to another position in the same PDF — "see Section 3.2", "Figure 4". | `DocumentLinkOut`. Following one offers **← Back to where you were**, the **return pill** (`ReturnPill.jsx`). |
| **Location point** | A place in the paper the reader marked to come back to: a double-click on bare paper with the arrow. Not an annotation: nothing is drawn on the page or saved, and it lasts for the visit. It is an entry in the paper's own history, beside the places followed links left, so `[` (or the **return pill**) comes back to it, at the same scroll and zoom, with the ripple on the spot that was double-clicked. The ripple plays once as the place is marked too. One marked close to the place marked last (same page, within 48 px on screen) replaces it, so stray extra presses leave one place. | `markPlace()` in `viewer/src/App.jsx`, `blankDoubleClick.js`; a view in `linkHistory` with `marked: true`. An **anchor** (§3) is dropped with the anchor tool only. |
| **Job** | Work the server took on and finishes after answering: reading an upload, a card's picture, an email. A request queues it; the **worker** runs it; the client polls it. | `jobs`, `services/jobs.py`, `worker.py`, `GET /api/jobs/<uuid>` (`JobOut`: `queued`, `running`, `done`, `failed`). A paper's pass is also visible as `papers.references_status`. |
| **Resolution** | What the bibliographic lookup added to a reference. | `resolved_status` is null until the reference is first opened, then `ok` or `bibliography` (the lookup found nothing and the printed line stands). Kept once filled. |
| **Section** | One heading the paper declares, and the run of the paper under it — down to a subsection, no further. | Read from the PDF's own outline and from nowhere else; a paper without an outline has no sections. Float bookmarks (`Fig. 3 …`, `Table 1 …`) are dropped. An **appendix** is a section marked as back matter: the part after the bibliography, or one that names itself. A journal's **end-of-paper notices** (Acknowledgements, Competing interests, Data availability…) are headings but not sections. `sections.js`. |
| **Navigator** | The viewer's navigation, and the only kind it has: the paper drawn to length across the bar, its sections as segments as wide as they are long, the reader's anchors (triangles) in a lane beneath at the same scale, and a marker at the middle of the window. A press goes to exactly that place. | `Navigator.jsx`, `.navigator-*`. It draws apparatus and annotations on one scale, which is what makes an anchor legible as being *in* a section. |

Reading a bibliography happens once per **paper** and is kept, so only the
first user of a PDF waits.

## 5. Boards

| Term | Meaning | Notes |
| --- | --- | --- |
| **Board** | A private ideation space inside one user's nook. | `boards`. Two addresses, as a paper has: its **jacket** (§2), and the canvas it opens on, served full-screen at `/boards/<uuid>`. |
| **Card** | One item on a board. Its kind is `comment`, `excerpt`, `image`, `file`, `youtube`, `bilibili` or `webpage`. | `board_items`, `BoardItemOut`. |
| **Board group** | A grouping of cards: a **booklet** or a **collection**. | `board_groups.kind`. Not a stroke group (§3). |
| **Excerpt** | Text carried out of the viewer onto a board — a selection, a painted passage, or a clip's contents. | `board_items.excerpt_text`. Unwrapped from the PDF's visual line breaks on the way out; genuine paragraph breaks kept. |
| **Backlink** | The canonical viewer URL a card keeps, so it can send the user back to the place its excerpt came from. | `board_items.source_url`. Canonical rather than machine-local, so it survives leaving one computer. Only a card has one; the viewer's way out is the **home button** (§6). |
| **Staged** | A card that has arrived but not yet been placed. It waits in a tray until dragged onto the board. | `board_items.staged`. |

## 6. Sharing

| Term | Meaning | Notes |
| --- | --- | --- |
| **Sharable** | A link that opens a PDF in the viewer for whoever holds it, signed in or not. The code in the link is the whole of the permission. | `sharables`, `shared/api/sharables.js`. Handed out as `papol.io/s/<code>`: ten random characters of `0-9A-Za-z`, case-sensitive, drawn fresh and kept unique by the table's primary key. Links named any other way before (UUIDs, and twelve lower-case characters) were given one in their place by migration 0006; the old URLs no longer open. |
| **Rich** | A sharable carrying one user's **reading**. Belongs to them, shown on their paper's jacket, theirs to revoke. | `Paper.sharable_uuid` is the viewer's own rich link. |
| **Lean** | A sharable carrying the PDF alone. One per paper, belongs to nobody, names no user. | Never shown on a paper's jacket and never counted against its maker. The paper's own viewer URL, `/viewer/?pdf=<sha256>`, is a lean link too — its bytes are public under that digest — and a lean short link leads there. |
| **Demote** | To turn a rich link lean, permanently, when the user takes the paper out of their nook or drops their annotations. Putting the paper back never re-exposes annotations to anyone still holding the link. | `POST /api/sharables/<uuid>/lean`. |
| **Revoke** | To stop a link opening at all. Final; sharing again mints a new one. | `revokeSharable()`, `DELETE /api/sharables/<uuid>`, `revoked_at`. The row survives revocation, so a revoked link answers "no longer shared" rather than 404. |
| **Home button** | The house worn by the viewer, the board and the desktop toolbar alike: out of this document and into the place it is kept, its **jacket** (§2). | `source.homeHref`, `papolHome()`. It leads to Papol itself only where there is no jacket to reach: a shared reading, or a file opened from disk. It never steps *backwards*: it leads to where the work is kept, not to wherever this reader came from, so one house serves a link, a bookmark and a reload alike. Not a **backlink** (§5), and not the library app's **Back**, which is page history. |

**Sharing is not displaying.** A shelf says who can *find* the paper; a link
says who may *read this PDF*. Neither moves the other.

## 7. Projects

| Term | Meaning | Notes |
| --- | --- | --- |
| **Project** | A few users reading together: the papers they gather, the boards they think on, and the digs about both. | `projects`, `ProjectPage.jsx`, `/project/<uuid>`. Online only. |
| **Member** / **Keeper** | Someone in a project; a keeper can also invite, take papers out and make others keepers. | `project_members.is_keeper`. |
| **Project colour** | The colour one member sees one project in, in their own nook: the project's bar in the rail, and on the bar of each paper they keep that the project holds, one length of the bar after the shelf's colour for each such project. The member's, not the project's: given on joining, the first of the palette none of their other projects wears, and theirs to change in Manage. Nobody else sees it. | `project_members.color` (migration 0068), `PROJECT_COLORS`, `freeColor()` (`routes/projects.ts`); `color` on a project for its reader, set with `PUT /api/projects/<uuid>/membership`; `project_uuids` on the papers of `GET /api/users/<uuid>/nook`, to its user alone; `projectBar.js`, `--desk-bar`, *Project colors* in `NookManager.jsx`. Not synchronized: a project is read online. |
| **Shown in my nook** | A member's own choice, project by project: whether that project's papers and boards are listed in their nook beside what they keep. Off to begin with, so a nook lists only what its user keeps. On, the project's papers they do not keep are listed under All papers, each in the project's colour and naming the project, and its boards follow their own in the rail. Nobody chooses it for another, and nobody else sees the result. | `project_members.shows_in_nook` (migration 0069); `shows_in_nook` on a project for its reader, set with `PUT /api/projects/<uuid>/membership`; `project_papers` and `project_boards` in `GET /api/users/<uuid>/nook`, to its user alone (`projectHoldingsStatements`); `showInNook()`, *My preferences* in a project's Manage tab (`ProjectPage.jsx`), `nookRows()` (`projectBar.js`). |
| **Invitation** | A keeper asking someone in Papol to join their project. Nobody is put into a project: the invited one is told in their inbox (kind `project_invitation`) and by email as often as they chose (`project_invitation`, immediately to begin with), sees it waiting in their nook's rail and at the project's door, and answers **Accept** (a member at once, and the keeper's inbox says so) or **Not now** (quiet: the keeper is never told and still reads *Invited*). The keeper takes it back in Manage. Inviting someone who asked to join lets them in. The **invitation link** is the other way in: whoever follows it joins. | `project_invitations` (migration 0059), `POST`/`DELETE /api/projects/<uuid>/invitations`, `POST /api/projects/<uuid>/invitation/accept\|decline`, `project_invitations` in the nook, `invitation` on a project's door; `InvitePerson`, `Invited` (`ProjectPage.jsx`), `ProjectInvitations` (`NookDesk.jsx`), `InboxPage.jsx`. |
| **Brief** | A paper as one project sees it: its digs (one per member who wrote about it), then the digs made inside it on its anchors, ink and clips in reading order, each saying its page ("on page 5") and, on ink or a clip, showing that piece of the page under the line that says who wrote it (`DigShown.jsx`, `subject.shows`), as the Digs tab does on its first line, after who and when, and who added it, with Read, Add to my nook and Take out. A place opens the paper there, the annotation picked out and that dig open beside it. In the viewer, with the project on and room beside the sheets, the same digs stand in the **margin** as their writers' faces, each level with what it is about and the paper's own at the head of the first page, with a gold dot for news; a face opens that dig and its posts right there. The jacket says what a paper is; the brief says what this group makes of it. | `PaperBrief.jsx`. Not a page: picking a paper in the project's Papers tab shows its brief beside the list on a wide window and under its row on a narrow one. The pick stays out of the address and is kept for the visit. |
| **Dig** | One person's writing **about one thing**: a paper, a card, or an annotation (an anchor, ink or a clip); never the project, a board as a whole, another dig or a post in one. A dig **carries its own words**: digging is writing, in one act. It is its **owner's**, the member who wrote it, and a thing holds one dig per member; **anyone** can post in it. Only its owner rewords it or removes it, posts and all. Opened from the **dig pin**, the one mark for a dig: a spade, tipped as if in use. Every thing that can hold one wears the pin at the end of its name line (a card's header strip), hidden until you reach for the thing, and counting every dig and post on it once there is one. The card opens on your own dig, else the latest, with the owners to switch between when there are several. | Store: `digs` (its words in `digs.text`) and `dig_posts` (migration 0016, which replaced `discussions`), keyed by a **subject** and an owner, `digs.user_uuid`. API: `/api/projects/<uuid>/digs`, `/api/digs/<uuid>`, `/api/dig-posts/<uuid>`. Code: the pin and card are still `TalkPin` and `TalkCard` (`shared/ui/Talk.jsx`). |
| **Post** | One piece of writing in someone's dig, after its own words; anyone can post in any dig. Only its writer edits it or takes it back, and the dig stays. Written in the box a reply in a thread is written in, and read in the same row: words, pictures and files, and mentions. | `dig_posts`, `dig_post_files`, `dig_mentions`, `ui/ThreadComposer.jsx`, `ui/Said.jsx`. |
| **Subject** | What a dig is about, as a key: `paper:<sha256>`, `card:<uuid>`, `annotation:<uuid>`. | `subjectKey()`, `subjectOut()`. The database holds it to exactly that: a `CHECK` on `digs` (migration 0018) accepts only these three kinds, each matching the one link column it names, so no dig can be about another dig, a post or anything else. |
| **Project on** | The viewer's optional project: a paper opened with one of the reader's projects on (`?project=<uuid>`) shows every member's anchors, ink and clips on it, each in its author's colour, the reader's own included. The reader's own are theirs to change; the others' can be read, followed and dug into. Off, the paper shows the reader's own alone. | `viewer/src/project.js`, `GET /api/projects/<uuid>/papers/<sha256>/annotations`, the project pill in the viewer bar (`.project-pill`), `annotationViewerPath()`. A brief's Read opens the viewer with its project on; a link to a dig on an annotation adds `&annotation=<uuid>&dig=<uuid>`, and the viewer lands on it with the dig open. |

**A dig is always about something.** There is no dig about nothing and no
project-wide chat room, and so no dig about the project itself.
Free talk among friends has its own place and its own word: a **thread** in
the Lounge (§1), which starts from a place in a paper and is not a dig.
A dig cannot be dug, nor can a post in one: when talk wanders onto another
thing, the reader starts a dig on that thing.

**Everything written about a thing is a dig** (decided 2026-09-28). A
member's **thought** on a paper is their dig on the paper, its words the
line on their chip. There is no *note* (2026-09-29): what anyone writes at
a place on a page is their dig on its **anchor**, with or without a
project on. An anchor, ink and a clip each stand on their own, and each
can be dug when someone wants to; every one offers the dig the same way,
under the spade. Outside any project a dig is its writer's own: about a
paper or one of their own marks (`project_uuid` null).
The paper need not be in their nook (2026-11-27). Who else reads it
follows the shelf the paper sits on, `writingShown()`: on a public shelf
their friends and the projects holding the paper do, on a private shelf
nobody does, and a paper they never put on any shelf counts as on a
public one. A paper taken out of the nook is withdrawn, and what was
written on it is its writer's alone until it is back on a public shelf. *Discussion* and *note* have
left the vocabulary.

## 8. Handoff to Papol for Mac

| Term | Meaning | Notes |
| --- | --- | --- |
| **Papol for Mac** | The native macOS app. Same three surfaces, same account: a paper open in a browser and in the app is one paper, not a copy. | `desktop/`. |
| **Handoff** | Moving the document in front of the user *right now* from the browser into the app: same document, same place. | `shared/macHandoff.js`, `MacHandoffBar.jsx`. Distinct from the **download banner**, which advertises the app in general. |
| **Handoff address** | The web address the user is already at, re-addressed to the app: `https://host/papol/viewer/?pdf=…` becomes `papol://host/papol/viewer/?pdf=…`. | Only the keys naming a document and a place in it cross over, because anyone at all can send the app one of these. |
| **Document** | What the offer names: *this paper* or *this board*. Never "the app". | `handoffDocument()`. |
| **Not now / Don't ask again** | The two answers: this document, or this browser. Papol never opens the app without being asked. | `DEFERRED_KEY`, `RETIRED_KEY`. |

Papol **cannot tell whether the app is installed** and does not pretend to.
The only signal is whether the tab loses attention shortly after asking, which
is a guess, so the bar never announces a verdict about the user's computer.

## 9. Surfaces and platform

| Term | Meaning | Notes |
| --- | --- | --- |
| **Surface** | One of Papol's three browser entry points: **library** (`frontend`), **viewer**, **board**. Separate applications that share `shared/` and never import one another. | Enforced by the dependency-boundary test; `docs/application-boundaries.md`. |
| **Adapter** | Per-application platform wiring, in each surface's `configurePlatform.js`: the only layer that imports Tauri. | |
| **Native repository** | The finite set of desktop queries and atomic transactions exposed to the bundled UI, mirrored by a closed enum in Rust. | `shared/nativeData.js`. |
| **Listing** | What the macOS paper browser's sidebar is showing: `all`, `shelf:<uuid>`, `tag:<uuid>` or `boards`. | `desktopListings.js`, `?listing=`. |
| **Sync change** | One row's movement between a replica and the server: the operation is `upsert` or `delete`. | `cloudflare/src/sync/`. A **revision** is the server-side counter per row; a **tombstone** is a `deleted_at` that stands in for the row; the **outbox** is the durable local record committed in the same transaction as the edit it describes. |
| **Schema version** | The one number that names the data model and the wire that carries it. The developer bumps it when a change lands that an existing database, replica or build cannot be read under. | `schema_version` in `schema/sync_registry.json`. The server refuses to start on a database at another version; the desktop discards a replica at another version and synchronizes the account back; every request carries it as `X-Papol-Schema`, and the server answers 426 to any other. Nothing detects shape. |
| **Client gate** | The 426 a client built for another schema version receives, and the covering panel it shows. | `services/client_requirements.py`, `shared/clientCompatibility.js`, `CompatibilityGate.jsx`. |
| **Feature state** | Something Papol has shown a user, or been told by them, remembered in this browser. | One list in `shared/featureStates.js`, so Admin can list and reset them. |

## 10. Voice

From `frontend/DESIGN.md` §Voice, which governs every label above:

- Labels that **name the user's own content** say *my*: "My nook",
  "Add to my nook". The thought's label is "Why it matters".
- Prose that **speaks to** the user says *you / your*: placeholders,
  warnings, confirmations, empty states.
- The test: a heading or button naming a thing that belongs to the user is
  "my"; the app talking is "your".

---

## 11. Words to prefer

For all prose and all new identifiers.

| Say | Not | Because |
| --- | --- | --- |
| copy | entry, my paper | One noun for the per-user row. |
| annotation | mark | One noun for the umbrella, in all three registers. |
| public shelf, private shelf | on display, displayed, hidden | Whether a copy is seen at all is a property of the shelf. |
| paint *(verb)* | paint *(noun)* | The noun is **ink**. |
| ink | paint *(noun)* | Ink is the substance, the kind and the stored stroke. |
| reading | "my notes and annotations" | The reading is the unit a rich link carries. |
| revoke | close | A revoked link does not reopen. |
| the copy's user | the paper's owner | A copy is owned; a paper is not. |
| jacket | paper page, board page | A page is a sheet of a PDF. |
| listing | source | Source is where a document or a card came from. |
| stroke group, board group | group | Two unrelated groupings; say which. |
