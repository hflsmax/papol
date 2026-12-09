# Newsletters

Letters from the admin to Papol's users about what shipped, one directory
each, named by the day it covers up to: `YYYY-MM-DD-<topic>/`. Each is
drafted in a pull request and reviewed there; merging it means the text is
approved, not that it was sent.

Each directory holds:

- `letter.md`: the letter as it reads, in Markdown. GitHub renders it in the
  pull request, and the admin page's Email users form offers it as a Draft:
  choosing it fills the subject (the `# ` title) and the body, which is sent
  as a formatted email with a plain-text copy.

Its pictures are GIFs of each feature in use (`scripts/feature-letter/record.mjs`),
kept in the bucket under `admin/`, apart from what users upload, and
named by their content hash (`scripts/feature-letter/publish.sh`). The letter
links them by their `https://papol.io/letter-pictures/<sha256>.gif` address, so
the same Markdown shows them on GitHub and in the email.

Sending is the owner's. How a letter is drafted is in
`.claude/skills/feature-letter/SKILL.md`.

| Letter | Covers |
|---|---|
| [2026-09-25-whats-new](2026-09-25-whats-new/letter.md) | 2026-09-21 to 2026-09-25: Intelligent link navigation, Reverse citation, Folder Drop, Tiny links, Papol on your Mac, Reading log |
| [2026-09-30-telescoping](2026-09-30-telescoping/letter.md) | Telescoping: named inference rules on hover, click and ⌘ click (PRs #358, #359, #362) |
| [2026-11-22-friends](2026-11-22-friends/letter.md) | Friends and the Lounge, framed as who sees what (PR #545) |
| [2026-11-25-dark-mode](2026-11-25-dark-mode/letter.md) | Dark mode for PDF pages in the viewer (PR #602) |
| [2026-12-01-scanned-papers](2026-12-01-scanned-papers/letter.md) | Scanned papers: OCR brings Papol's navigation to scans (PR #658) |
| [2026-12-09-dig-tags](2026-12-09-dig-tags/letter.md) | Tags in digs: type # to tag a dig, and Digs gathers them by tag (PRs #699, #720) |
