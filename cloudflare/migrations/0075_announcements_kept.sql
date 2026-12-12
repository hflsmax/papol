-- The announcements an admin emails are kept, so that a member can read
-- them in Papol too (the Announcements tab of their own page). Until now
-- an announcement was only a job that sent its copies, forgotten with the
-- job after ninety days, and Resend's record, which only the admin sees.
--
-- One sent to every open account is everyone's to read, whoever joins
-- later included. One sent to accounts the admin picked is read by those
-- accounts alone, each named in announcement_recipients. A test, sent to
-- the admin alone, is not kept. The body is the letter as the admin wrote
-- it, in Markdown (src/jobs/letter.ts).
CREATE TABLE announcements (
	uuid VARCHAR(36) NOT NULL,
	subject TEXT NOT NULL,
	body TEXT NOT NULL,
	to_everyone INTEGER NOT NULL,
	sent_at DATETIME NOT NULL,
	PRIMARY KEY (uuid)
);
CREATE INDEX ix_announcements_sent_at ON announcements (sent_at);

CREATE TABLE announcement_recipients (
	user_uuid VARCHAR(36) NOT NULL,
	announcement_uuid VARCHAR(36) NOT NULL,
	PRIMARY KEY (user_uuid, announcement_uuid),
	FOREIGN KEY(user_uuid) REFERENCES users (uuid),
	FOREIGN KEY(announcement_uuid) REFERENCES announcements (uuid)
);
CREATE INDEX ix_announcement_recipients_announcement_uuid ON announcement_recipients (announcement_uuid);

-- The six announcements sent before this table, each as its job held it
-- on 2026-12-12: the subject, the words and the time of the send that
-- went to every account then open (the tests to the admin before each
-- are left out). The first one's pictures are named where they are now
-- served, papol.io/letter-pictures/, as files.papol.io has gone. A
-- semicolon in a letter is written char(59), so that no tool that splits
-- this file into statements cuts a letter in two.
INSERT INTO announcements (uuid, subject, body, to_everyone, sent_at) VALUES ('486912ad-73ec-4272-a54a-46f184023813', 'What''s new in Papol', '# What''s new in Papol

*September 25, 2026*

Hello,

This week Papol migrated to Cloudflare''s global cloud, and it now has its own
domain, papol.io. Your data and your visits to Papol are now backed by
Cloudflare''s security and reliability, and you should notice Papol responding
faster. Here are this week''s new features, the most useful first.

## 1. Intelligent link navigation

In an ordinary PDF reader, clicking "Figure 7" takes you to its page, and you
scroll and zoom to find the figure. In Papol, the figure appears centred and
zoomed to fill your window, even in a two-column paper.

![In a two-column paper, clicking "Figure 7" brings the figure to the middle of the window, zoomed to fill it' || char(59) || ' Back to page 7 returns to the paragraph](https://papol.io/letter-pictures/d5670bfbb38271c324eaad73208da009d19fb1cbee964bed3908f7695289d297.gif)

## 2. Reverse citation

To see how a paper uses one source, you normally search for "[47]" and hope
you catch every mention. In Papol, click **[47]** and a card tells you
"Cited 7 times in this paper"' || char(59) || ' ↑ and ↓ take you to each place while the card
stays put.

![Clicking [47] opens its card, "Cited 7 times in this paper"' || char(59) || ' the arrows step through each place, from page 3 to page 8](https://papol.io/letter-pictures/63ab5dce6a19d5fb757bb04b2437fed551405abba06e28e428585f23079626a3.gif)

## 3. Folder Drop

Bring a literature review your AI agent gathers into Papol in one go: every
PDF, with the agent''s reason for picking each one. Click **Add a
folder**, give your agent the one-line prompt Papol shows you, and drop the
folder it fills onto any upload box.

![The folder "Transformers review" dropped on the upload box: one new paper with the agent''s note, one behind a paywall, one already in the nook, then Add 1 paper](https://papol.io/letter-pictures/46f5053f27a11a7558ca5b5dd64a55fa91332208646d06b3b3a4929d28d63d26.gif)

## 4. Tiny links

A share link now fits in any message: [papol.io/s/MTFplaGHa6](https://papol.io/s/MTFplaGHa6). The person
you send it to sees your annotations.

## 5. Papol on your Mac

The Papol Mac app is released, and the latest version is 0.5.6. It works
offline, so you can read your papers without an internet connection.

## 6. Reading log

See how much of your week went to reading. **My activity** on your profile
shows your reading time by day, week or month, and for each paper. Only you
can see it.

![My activity by week, by month, paper by paper, and for one day](https://papol.io/letter-pictures/5081b411893efa8a4b1c32f2ddc95dc9e96ce91583a066a4a5853abef9cb1865.gif)


The Papol team', 1, '2026-09-25T23:17:01.013Z');
INSERT INTO announcements (uuid, subject, body, to_everyone, sent_at) VALUES ('6390e5ee-07ae-4c8b-b5e1-f7f0394e354d', 'Telescoping: Papol is built for PL researchers', '# Telescoping: Papol is building the best features for programming language researchers

*September 30, 2026*

Hello,

Papol exists to take the friction out of reading papers, and we are building
the best features for programming language researchers. Today we are
launching our most exciting one yet: telescoping.

If you work in programming languages, you know the ritual. A proof cites
T-App on page 8, the rule is defined on page 7, and you scroll back and forth
until you have it memorised. Telescoping ends the scrolling: every mention of
a named rule in a paper now leads to the rule itself.

There are three ways to use it.

**Hover.** Rest the pointer on a rule''s name and the rule appears right under
the line you are reading. Move on and it is gone.

![Resting the pointer on T-Var, T-Abs and T-App in turn shows each rule under the line](https://papol.io/assets/letters/telescoping-hover.gif)

**Click.** Go to the rule''s definition. Press `[` to return to where you were,
and `]` to go there again.

![Clicking T-App goes to its definition on page 7, then the bracket keys go back to page 8, to the rule again, and back](https://papol.io/assets/letters/telescoping-click.gif)

**⌘ Click.** Keep a clip of the rule beside
its name, so it stays with you as you read the proof. Drag clips to arrange
them.

![⌘ clicking T-Var, T-Abs and T-App keeps each rule as a clip, set side by side under the line](https://papol.io/assets/letters/telescoping-clip.gif)

Telescoping is live on papol.io today, and in the latest Papol for Mac.

— the Papol Team', 1, '2026-09-30T12:49:34.146Z');
INSERT INTO announcements (uuid, subject, body, to_everyone, sent_at) VALUES ('e4bab25a-7cd5-4206-866f-caefff00ffa9', 'Papol''s new feature: Friends', 'Hello,

Our new Friends feature gives you the ability to control who can see your
notes on the papers.

**Friends.** Friends can read your digs(Papol''s term for notes) on the papers 
you keep on a public shelf. Papers on a private shelf stay completely private to you.

**Lounge.** You see new papers and boards your friends put on their public
shelves, with their thoughts, ratings and digs.

The Papol team', 1, '2026-11-22T23:47:08.232Z');
INSERT INTO announcements (uuid, subject, body, to_everyone, sent_at) VALUES ('e4467c8b-24d4-4cd4-b639-d01958f96778', 'Dark mode in Viewer', '# Dark mode in Viewer

*November 25, 2026*

Hello,

Papol now supports dark mode. Open a paper, press the gear
in the top bar, and turn on Dark mode.

![A paper in dark mode, with the gear''s menu open](https://papol.io/assets/letters/dark-mode.png)

The Papol team', 1, '2026-11-25T19:14:20.775Z');
INSERT INTO announcements (uuid, subject, body, to_everyone, sent_at) VALUES ('8188f869-cf3d-49a6-b821-e6a0c4724f41', 'Papol''s navigation now works on scanned papers', '# Papol''s navigation now works on scanned papers

*December 1, 2026*

Hello,

Many older papers are stored as pictures. We now run OCR on these papers
to support Papol''s signature navigation features.

Try [this paper](https://papol.io/viewer/?pdf=f0fdb6a3c196aee3a05c171ba53a7a45e99e2a318bb5400761eb07ce04bc9a5b)
and hover and click around.

![The pointer glides between (HinA) and (AinH) on page 3, and each rule shows under its line](https://papol.io/assets/letters/scanned-hover.gif)

The Papol team', 1, '2026-12-01T21:23:19.726Z');
INSERT INTO announcements (uuid, subject, body, to_everyone, sent_at) VALUES ('c5f608b6-59bc-41c4-89b4-1dd247e4b934', 'Organize your digs with tags', '# Organize your digs with tags

*December 9, 2026*

Hello,

At Papol, we believe the purpose of reading is to discover ideas.  **Digs** are how you record these ideas. 

We strive to make Papol experience effortless. You can now tag your digs to keep them organized. Use tags for questions, insights, todos, or whatever fits the way you read. Just type # while writing a dig.

To see all your digs, open [Digs](https://papol.io/digs) in the left rail of your nook.

![Typing # in a dig beside a page lists your tags under the caret](https://papol.io/assets/letters/dig-tags.png)

The Papol team

P.S. If you don''t already know, in the Papol viewer, press A and place an anchor to start a dig.', 1, '2026-12-09T17:26:44.615Z');
