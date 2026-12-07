// Taking your things with you. A user who cannot leave with what they
// wrote does not really own it, so everything Papol holds about a user comes
// out as one archive: the data as JSON, their digs again as Markdown for
// a person rather than a parser, and a manifest of the files — the PDFs
// named after the papers, the board files, the picture — saying where
// each one lives.
//
// The files themselves are not in it. Pushing a byte through a Worker's
// stream costs CPU whether or not the Worker looks at it, about 18 ms
// per megabyte measured, and a nook's PDFs are more megabytes than one
// invocation is given: an export that carried them was cut off mid-way.
// The website's "My data" button reads the manifest and fetches each
// file by its own URL, where the bucket's object is the response and
// costs the Worker nothing, and builds the zip in the browser. Anyone
// taking the export another way has files.json to do the same.
//
// A tar rather than a zip: each entry states its size and carries its
// bytes, which a browser can read back in a few lines with no library.

import { type User } from "../auth";
import { all, type Row } from "../db";
import { emailChoices } from "../emails";
import { boardFileKey, boardFileUrl, paperFileUrl, UPLOADS } from "../files";

function authorsOf(paper: Row): unknown[] {
  try { return paper.authors ? JSON.parse(paper.authors as string) : []; } catch { return [paper.authors]; }
}

function paperRef(paper: Row) {
  return { uuid: paper.sha256, title: paper.title, authors: authorsOf(paper), journal: paper.journal, year: paper.year, doi: paper.doi };
}

function bodyOf(row: Row): Record<string, unknown> {
  try { return JSON.parse((row.body as string) || "{}"); } catch { return {}; }
}

// A filename a person would recognise, out of a paper's title.
export function slug(text: string, limit = 60): string {
  const plain = (text || "").normalize("NFKD").replace(/[^\x00-\x7f]/g, "").replace(/[^\w\s-]/g, "").trim().toLowerCase().replace(/[\s_-]+/g, "-");
  return plain.slice(0, limit).replace(/^-+|-+$/g, "") || "paper";
}

// Everything Papol holds about this user, as plain data. What they have
// let go of — a removed copy, a deleted note, a deleted board — is not
// theirs any more and is not here.
export async function gather(db: D1Database, user: User) {
  const copies = await all<Row>(db, `SELECT c.*, p.sha256, p.title, p.authors, p.journal, p.year, p.doi, s.name AS shelf_name, s.is_public AS shelf_public
    FROM copies c JOIN papers p ON p.sha256 = c.paper_sha256 LEFT JOIN shelves s ON s.uuid = c.shelf_uuid
    WHERE c.user_uuid = ? AND c.deleted_at IS NULL AND c.kept ORDER BY c.created_at, c.uuid`, user.uuid);
  const tagsByCopy = new Map<string, string[]>();
  for (const link of await all<{ copy_uuid: string; name: string }>(db, `SELECT l.copy_uuid, t.name FROM copy_tags l JOIN tags t ON t.uuid = l.tag_uuid
      WHERE l.user_uuid = ? AND l.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY lower(t.name)`, user.uuid)) {
    (tagsByCopy.get(link.copy_uuid) ?? tagsByCopy.set(link.copy_uuid, []).get(link.copy_uuid)!).push(link.name);
  }
  const annotations = await all<Row>(db, `SELECT a.*, p.sha256, p.title, p.authors, p.journal, p.year, p.doi FROM annotations a LEFT JOIN papers p ON p.sha256 = a.paper_sha256
    WHERE a.user_uuid = ? AND a.deleted_at IS NULL ORDER BY a.paper_sha256, a.page, a.created_at, a.uuid`, user.uuid);
  const notifications = await all<Row>(db, "SELECT * FROM notifications WHERE user_uuid = ? ORDER BY created_at, uuid", user.uuid);
  const uploads = await all<Row>(db, "SELECT * FROM papers WHERE uploaded_by = ? ORDER BY created_at, sha256", user.uuid);
  const boards = await all<Row>(db, "SELECT * FROM boards WHERE user_uuid = ? AND deleted_at IS NULL ORDER BY created_at, uuid", user.uuid);
  const groups = await all<Row>(db, "SELECT g.* FROM board_groups g JOIN boards b ON b.uuid = g.board_uuid WHERE b.user_uuid = ? AND b.deleted_at IS NULL AND g.deleted_at IS NULL ORDER BY g.created_at, g.uuid", user.uuid);
  const items = await all<Row>(db, "SELECT i.* FROM board_items i JOIN boards b ON b.uuid = i.board_uuid WHERE b.user_uuid = ? AND b.deleted_at IS NULL AND i.deleted_at IS NULL ORDER BY i.created_at, i.uuid", user.uuid);
  const projects = await all<Row>(db, `SELECT p.uuid, p.name, m.is_keeper, m.joined_at FROM projects p JOIN project_members m ON m.project_uuid = p.uuid
    WHERE m.user_uuid = ? AND p.deleted_at IS NULL ORDER BY m.joined_at, p.uuid`, user.uuid);
  const projectPapers = await all<Row>(db, `SELECT pp.project_uuid, pp.added_at, p.sha256, p.title, p.authors, p.journal, p.year, p.doi
    FROM project_papers pp JOIN papers p ON p.sha256 = pp.paper_sha256 WHERE pp.added_by = ? ORDER BY pp.added_at, pp.uuid`, user.uuid);
  const posts = await all<Row>(db, `SELECT dp.dig_uuid, dp.body, dp.created_at, dp.edited_at, d.project_uuid
    FROM dig_posts dp JOIN digs d ON d.uuid = dp.dig_uuid WHERE dp.user_uuid = ? ORDER BY dp.created_at, dp.uuid`, user.uuid);
  const digs = await all<Row>(db, `SELECT uuid, project_uuid, subject, text, created_at, edited_at FROM digs WHERE user_uuid = ? ORDER BY created_at, uuid`, user.uuid);
  // Digs of one's own, outside any project, with the paper each is on.
  const ownDigs = await all<Row>(db, `SELECT d.uuid, d.subject, d.text, d.created_at, d.edited_at, d.annotation_uuid, a.page, p.sha256, p.title, p.authors, p.journal, p.year, p.doi
    FROM digs d LEFT JOIN annotations a ON a.uuid = d.annotation_uuid LEFT JOIN papers p ON p.sha256 = d.paper_sha256
    WHERE d.user_uuid = ? AND d.project_uuid IS NULL ORDER BY d.created_at, d.uuid`, user.uuid);
  const activity = await all<Row>(db, `SELECT a.subject, a.started_at, a.ended_at, a.seconds, p.title
    FROM activity a LEFT JOIN papers p ON p.sha256 = a.subject WHERE a.user_uuid = ? ORDER BY a.started_at, a.uuid`, user.uuid);

  const friends = await all<Row>(db, `SELECT u.display_name, u.affiliation, f.answered_at FROM friendships f
    JOIN users u ON u.uuid = CASE WHEN f.asker_uuid = ? THEN f.asked_uuid ELSE f.asker_uuid END
    WHERE f.state = 'friends' AND (f.asker_uuid = ? OR f.asked_uuid = ?) ORDER BY f.answered_at, f.uuid`, user.uuid, user.uuid, user.uuid);

  const paperOf = (row: Row) => row.sha256 ? paperRef(row) : null;
  return {
    // My friends.
    friends: { friends: friends.map((f) => ({ name: f.display_name, affiliation: f.affiliation ?? null, since: f.answered_at })) },
    profile: { uuid: user.uuid, email: user.email, display_name: user.display_name, affiliation: user.affiliation, email_public: Boolean(user.email_public), findable: Boolean(user.findable ?? 1), emails: await emailChoices(db, user), is_admin: Boolean(user.is_admin), joined: user.created_at },
    nook: copies.map((c) => ({
      paper: paperRef(c), summary: c.summary, thought: c.thought, on_display: Boolean(c.shelf_public), shelf: c.shelf_name ?? null, i_am_an_author: Boolean(c.is_author), pinned: Boolean(c.pinned),
      ratings: { expertise: c.rating_expertise, reading: c.rating_reading, liking: c.rating_liking },
      tags: tagsByCopy.get(c.uuid as string) ?? [], added: c.created_at,
      // What of it others see while it is on display.
      shown: { thought: Boolean(c.thought_public), ratings: Boolean(c.ratings_public), summary: Boolean(c.summary_public), tags: Boolean(c.tags_public) },
    })),
    // Places on the page, as fractions of it, y from the bottom.
    anchors: annotations.filter((a) => a.kind === "anchor").map((n) => ({
      uuid: n.uuid, paper: paperOf(n), page: n.page, anchor: bodyOf(n).anchor ?? null, placed: n.created_at,
    })),
    // What I wrote about a paper or a place on it, outside any project.
    digs: ownDigs.map((d) => ({
      dig: d.uuid, paper: paperOf(d), about: d.subject, anchor: d.annotation_uuid ?? null, page: d.page ?? null, text: d.text, written: d.created_at, edited: d.edited_at,
    })),
    // Fractions of the page, y from the bottom — the same coordinates an
    // anchor uses.
    ink: annotations.filter((a) => a.kind === "ink").map((i) => ({ uuid: i.uuid, paper: paperOf(i), page: i.page, ...bodyOf(i), drawn: i.created_at })),
    notifications: notifications.map((n) => ({ content: n.content, read: Boolean(n.read), received: n.created_at })),
    pdfs_i_uploaded: uploads.map((p) => ({ paper: paperRef(p), file: p.file_path, uploaded: p.created_at })),
    boards: boards.map((b) => ({
      uuid: b.uuid, shelf_uuid: b.shelf_uuid, name: b.name, description: b.description, created: b.created_at, updated: b.updated_at,
      groups: groups.filter((g) => g.board_uuid === b.uuid).map((g) => ({
        uuid: g.uuid, kind: g.kind, title: g.title, header: g.header, auto_arrange: Boolean(g.auto_arrange),
        item_uuids: items.filter((i) => i.board_uuid === b.uuid && i.group_uuid === g.uuid).map((i) => i.uuid),
      })),
      items: items.filter((i) => i.board_uuid === b.uuid).map((i) => ({
        uuid: i.uuid, group_uuid: i.group_uuid ?? null, kind: i.kind, content: i.content, file: i.file_path, original_filename: i.original_filename,
        mime_type: i.mime_type, source_url: i.source_url, text_align: i.text_align, x: i.x, y: i.y, width: i.width, created: i.created_at,
      })),
    })),
    // The projects I am in, and the papers I added to each.
    projects: projects.map((p) => ({
      uuid: p.uuid, name: p.name, i_keep_it: Boolean(p.is_keeper), joined: p.joined_at,
      papers_i_added: projectPapers.filter((pp) => pp.project_uuid === p.uuid).map((pp) => ({ paper: paperRef(pp), added: pp.added_at })),
      my_digs: digs.filter((d) => d.project_uuid === p.uuid).map((d) => ({ dig: d.uuid, about: d.subject, text: d.text, written: d.created_at, edited: d.edited_at })),
      what_i_wrote: posts.filter((d) => d.project_uuid === p.uuid).map((d) => ({ dig: d.dig_uuid, text: d.body, written: d.created_at, edited: d.edited_at })),
    })),
    // Every stretch of time spent reading a paper.
    activity: activity.map((a) => ({
      paper: { sha256: a.subject, title: a.title ?? null }, started: a.started_at, ended: a.ended_at, seconds: a.seconds,
    })),
  };
}

type Gathered = Awaited<ReturnType<typeof gather>>;

// My own digs again, for a person rather than a parser.
function digsMarkdown(data: Gathered, stamp: string): string {
  const lines = [`# Digs — ${data.profile.display_name}`, "", `${data.digs.length} digs, exported ${stamp}.`, ""];
  const byPaper = new Map<string, Gathered["digs"]>();
  for (const dig of data.digs) {
    const title = dig.paper ? String(dig.paper.title) : "(paper since removed)";
    (byPaper.get(title) ?? byPaper.set(title, []).get(title)!).push(dig);
  }
  for (const [title, digs] of byPaper) {
    lines.push(`## ${title}`, "");
    for (const dig of digs) lines.push(`### ${dig.anchor ? `Page ${dig.page ?? "?"}` : "The paper"}`, "", String(dig.text), "");
  }
  return lines.join("\n");
}

const README = `Your Papol export
=================

Everything Papol holds about you, as of {date}.

  profile.json        Your account: name, email, affiliation, when you joined.
  nook.json           The papers in your nook, with your ratings, your private
                      summaries and your one-line reasons for keeping them.
  anchors.json        Every place you marked on a page.
  digs.json           What you wrote about a paper or a place on it outside
                      any project.
  digs.md             The same digs, written out to be read.
  ink.json            What you drew on the page with the brush, as points on
                      the page rather than as a picture.
  notifications.json  What Papol has told you.
  uploads.json        The PDFs you contributed.
  boards.json         Your private boards and the position of every item.
  activity.json       When you were reading which paper: each stretch of time,
                      and how much of it counted.
  friends.json        Your friends.
  files.json          Every file that belongs with this export, with the name
                      it takes here and the URL on Papol it is fetched from.
  board-files/        Files and images attached to your boards.
  pdfs/               The PDF of every paper in your nook, named after the
                      paper rather than after the upload. A paper somebody
                      else uploaded and asked not to be downloaded is in
                      nook.json without its PDF here.
{avatar}
Papol sends the data and files.json; the website's "My data" button
fetches the PDFs, the board files and your picture and puts them into
the archive it saves, under the names files.json gives. If you took
this export another way, files.json says where each file is: fetch each
URL, signed in as you are, and save it under its path.

The PDFs are the files as they were uploaded to Papol. They are the
publishers' documents, not Papol's, and your rights over them are whatever
they were before Papol held a copy.

This export does not include your password, which Papol cannot read either
— it stores a hash, not the word you typed.
`;

const KEY = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
const BLOCK = 512;

function octal(value: number, width: number): string {
  return value.toString(8).padStart(width - 1, "0") + "\0";
}

// A ustar header: the path, split across `prefix` and `name` at a slash
// when it is longer than the name field, the size, and a checksum of the
// header itself, which is the only arithmetic tar asks for.
function header(path: string, size: number, mtime: number): Uint8Array {
  const encoder = new TextEncoder();
  let name = path, prefix = "";
  if (encoder.encode(path).length > 100) {
    const cut = path.lastIndexOf("/", 155);
    if (cut > 0) { prefix = path.slice(0, cut); name = path.slice(cut + 1); }
  }
  const block = new Uint8Array(BLOCK);
  const put = (offset: number, text: string) => block.set(encoder.encode(text), offset);
  put(0, name);
  put(100, octal(0o644, 8));
  put(108, octal(0, 8));
  put(116, octal(0, 8));
  put(124, octal(size, 12));
  put(136, octal(mtime, 12));
  put(148, "        ");
  put(156, "0");
  put(257, "ustar\0");
  put(263, "00");
  put(265, "papol");
  put(297, "papol");
  put(345, prefix);
  const sum = block.reduce((a, b) => a + b, 0);
  put(148, sum.toString(8).padStart(6, "0") + "\0 ");
  return block;
}

// Where a stored file lives and what it is called in the export, for the
// client that fetches it. The size is the bucket's word; a file the
// store no longer has is left out, as a missing file always was.
interface Located { path: string; url: string; size: number }

async function locate(env: Env, key: string, path: string, url: string): Promise<Located | null> {
  if (!KEY.test(key)) return null;
  const object = await env.FILES.head(key);
  return object ? { path, url, size: object.size } : null;
}

// The archive, as a body that is written as it is read.
export async function exportArchive(env: Env, user: User): Promise<Response> {
  const stamp = new Date().toISOString().slice(0, 10);
  const root = `papol-export-${stamp}`;
  const mtime = Math.floor(Date.now() / 1000);
  const data = await gather(env.DB, user);
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();

  const write = async () => {
    const send = async (bytes: Uint8Array) => {
      const writer = writable.getWriter();
      try { await writer.write(bytes); } finally { writer.releaseLock(); }
    };
    const padding = (size: number) => new Uint8Array((BLOCK - (size % BLOCK)) % BLOCK);
    const text = async (name: string, content: string) => {
      const bytes = new TextEncoder().encode(content);
      await send(header(`${root}/${name}`, bytes.length, mtime));
      await send(bytes);
      await send(padding(bytes.length));
    };
    try {
      const located: Located[] = [];
      let avatarLine = "";
      if (user.avatar_path) {
        const suffix = user.avatar_path.slice(user.avatar_path.lastIndexOf("."));
        const avatar = await locate(env, `${UPLOADS}${user.avatar_path}`, `avatar${suffix}`, `/${UPLOADS}${user.avatar_path}`);
        if (avatar) { located.push(avatar); avatarLine = `  avatar${suffix}        Your picture.\n`; }
      }
      // One PDF per paper in the nook, named after the paper. Two papers
      // can slug the same, so the second gets a number.
      const seen = new Set<string>();
      // A paper whose uploader withheld its file (mayDownload) is listed
      // in nook.json as every paper is, and its PDF is left out for
      // anyone but that uploader.
      for (const kept of await all<{ file_path: string; title: string; year: number | null }>(env.DB,
          `SELECT p.file_path, p.title, p.year FROM copies c JOIN papers p ON p.sha256 = c.paper_sha256
           WHERE c.user_uuid = ? AND c.deleted_at IS NULL AND c.kept AND (p.can_download = 1 OR p.uploaded_by = c.user_uuid) ORDER BY c.created_at, c.uuid`, user.uuid)) {
        const base = kept.year ? `${slug(kept.title)}-${kept.year}` : slug(kept.title);
        let candidate = `${base}.pdf`;
        for (let n = 2; seen.has(candidate); n++) candidate = `${base}-${n}.pdf`;
        const pdf = await locate(env, `${UPLOADS}${kept.file_path}`, `pdfs/${candidate}`, await paperFileUrl(env, kept.file_path));
        if (pdf) { located.push(pdf); seen.add(candidate); }
      }
      for (const board of data.boards) {
        for (const item of board.items) {
          if (!item.file) continue;
          const filename = String(item.original_filename || String(item.file).split("/").pop()).split("/").pop();
          const file = await locate(env, boardFileKey(String(item.file)), `board-files/${board.uuid}/${item.uuid}-${filename}`, boardFileUrl({ uuid: String(item.uuid), file_path: String(item.file) })!);
          if (file) located.push(file);
        }
      }

      await text("README.txt", README.replace("{date}", stamp).replace("{avatar}", avatarLine));
      const files: [string, unknown][] = [
        ["profile", data.profile], ["nook", data.nook], ["anchors", data.anchors], ["digs", data.digs], ["ink", data.ink],
        ["notifications", data.notifications], ["uploads", data.pdfs_i_uploaded], ["boards", data.boards], ["activity", data.activity], ["friends", data.friends], ["files", located],
      ];
      for (const [name, payload] of files) await text(`${name}.json`, JSON.stringify(payload, null, 2));
      await text("digs.md", digsMarkdown(data, stamp));
      // Two empty blocks end the archive.
      await send(new Uint8Array(BLOCK * 2));
      await writable.close();
    } catch (error) {
      // The client sees a body that ends early; the log says why.
      console.error(`Export for ${user.uuid} aborted: ${(error as Error)?.message ?? error}`);
      await writable.abort(error);
    }
  };
  void write();

  return new Response(readable, {
    headers: { "content-type": "application/x-tar", "content-disposition": `attachment; filename="${root}.tar"` },
  });
}
