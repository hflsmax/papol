import { describe, expect, it } from "vitest";
import { escape, letterHtml, letterText, linked, textHtml } from "../src/jobs/letter";
import { linksIn } from "../src/linkPreview";

describe("the links in what was said", () => {
  it("reads an address with brackets of its own whole, named or bare", () => {
    const mars = "https://en.wikipedia.org/wiki/Cydonia_(Mars)";
    expect(linksIn(`[faces on mars](${mars})`)).toEqual([mars]);
    expect(linksIn(`(as at ${mars}), and (see https://example.org/a).`)).toEqual([mars, "https://example.org/a"]);
  });
});

describe("an announcement's Markdown, as an email", () => {
  const letter = [
    "# What's new in Papol",
    "Hello,",
    "Papol moved to **Cloudflare**, at [papol.io](https://papol.io).\nIt reads `[`.",
    "## 1. Intelligent link navigation",
    "![A link followed](https://files.papol.io/admin/abc.gif)",
    "- one\n- two",
    "---",
    "The Papol team",
  ].join("\n\n");

  it("makes HTML: headings, paragraphs, marks, links and pictures", () => {
    const html = letterHtml(letter, "https://papol.io");
    expect(html).toMatch(/<h1 style="[^"]+">What's new in Papol<\/h1>/);
    expect(html).toMatch(/<h2 style="[^"]+">1. Intelligent link navigation<\/h2>/);
    expect(html).toContain("<strong>Cloudflare</strong>");
    expect(html).toMatch(/<a href="https:\/\/papol.io" style="[^"]+">papol.io<\/a>/);
    expect(html).toMatch(/<code style="[^"]+">\[<\/code>/);
    expect(html).toMatch(/<img src="https:\/\/files.papol.io\/admin\/abc.gif" alt="A link followed" style="[^"]+">/);
    expect(html).toContain("<li>one</li><li>two</li>");
    expect(html).toMatch(/<hr style=/);
    // A line break inside a paragraph is a space, as Markdown reads it.
    expect(html).toContain("papol.io</a>. It reads");
  });

  it("takes a link whose address holds brackets of its own", () => {
    const html = letterHtml("See [faces on mars](https://en.wikipedia.org/wiki/Cydonia_(Mars)).", "https://papol.io");
    expect(html).toMatch(/<a href="https:\/\/en.wikipedia.org\/wiki\/Cydonia_\(Mars\)" style="[^"]+">faces on mars<\/a>\./);
  });

  it("takes a picture or link whose words hold brackets, as \"[47]\"", () => {
    const html = letterHtml("![Clicking [47] opens its card](https://files.papol.io/admin/b.gif)\n\nSee [the [1] note](https://papol.io).", "https://papol.io");
    expect(html).toMatch(/<img src="https:\/\/files.papol.io\/admin\/b.gif" alt="Clicking \[47\] opens its card"/);
    expect(html).toMatch(/<a href="https:\/\/papol.io" style="[^"]+">the \[1\] note<\/a>/);
    expect(letterText("![Clicking [47] opens](https://x.test/b.gif)\n\nEnd.")).toBe("End.");
  });

  it("escapes what is typed, and links only web addresses", () => {
    const html = letterHtml('<script>alert(1)</script> [x](javascript:alert(1)) ![y](data:image/png;base64,AA) "quoted"', "https://papol.io");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toMatch(/href="javascript/);
    expect(html).not.toMatch(/src="data:/);
    expect(html).toContain("&quot;quoted&quot;");
  });

  it("makes plain text: the marks off, a link's address after its words, no pictures", () => {
    const text = letterText(letter);
    expect(text).toContain("WHAT'S NEW IN PAPOL");
    expect(text).toContain("Papol moved to Cloudflare, at https://papol.io.");
    expect(text).not.toContain("files.papol.io");
    expect(text).toContain("- one\n- two");
    expect(letterText("[the letter](https://example.org/a)")).toBe("the letter (https://example.org/a)");
  });

  it("leaves a plain-text announcement as it was written", () => {
    expect(letterText("Hello,\n\nPapol is live.")).toBe("Hello,\n\nPapol is live.");
  });
});

describe("a web address in an email", () => {
  const a = (url: string, words = url) => `<a href="${url}" style="color:#1a5fb4;">${words}</a>`;
  const link = (text: string) => linked(escape(text), "https://papol.io/");

  it("is a link when it is Papol's, without the punctuation around it", () => {
    expect(link("See https://papol.io/lounge.")).toBe(`See ${a("https://papol.io/lounge")}.`);
    expect(link("(at http://papol.io/u/1), then")).toBe(`(at ${a("http://papol.io/u/1")}), then`);
    expect(link("https://papol.io/wiki/Lisp_(language)!")).toBe(`${a("https://papol.io/wiki/Lisp_(language)")}!`);
    expect(link("“https://PAPOL.io/a?b=1&c=2”")).toBe(`“${a("https://PAPOL.io/a?b=1&amp;c=2")}”`);
    expect(link("https://files.papol.io/a.png")).toBe(a("https://files.papol.io/a.png"));
  });

  it("stays text when it is anywhere else", () => {
    for (const text of [
      "https://arxiv.org/abs/1810.04805", "https://notpapol.io/", "https://papol.io.elsewhere.test/", "https://papol.io@elsewhere.test/",
      "https://papol.io:x@elsewhere.test/", "https://elsewhere.test/?https://papol.io/", "javascript:alert(1) ftp://papol.io mailto:a@papol.io https://",
    ]) expect(link(text)).toBe(escape(text));
  });

  it("cannot become markup", () => {
    expect(link('https://papol.io/"onmouseover="x" <b>')).toBe(`${a("https://papol.io/")}&quot;onmouseover=&quot;x&quot; &lt;b&gt;`);
    expect(link("https://papol.io/<script>")).toBe(`${a("https://papol.io/")}&lt;script&gt;`);
  });

  it("is a link written bare in an announcement, and a Markdown link is left as written", () => {
    const html = letterHtml("Read https://papol.io/learn, or [https://papol.io](https://papol.io) and [arXiv](https://arxiv.org), not `https://papol.io/code` or https://arxiv.org/abs/1.\n\n**https://papol.io/b**", "https://papol.io");
    expect(html).toContain(`Read ${a("https://papol.io/learn")}, or ${a("https://papol.io")} and ${a("https://arxiv.org", "arXiv")}, not <code`);
    expect(html).toContain(">https://papol.io/code</code> or https://arxiv.org/abs/1.</p>");
    expect(html).toContain(`<strong>${a("https://papol.io/b")}</strong>`);
    expect(html.match(/<a /g)).toHaveLength(4);
  });

  it("is a link in an email written as plain text, which keeps its lines", () => {
    const html = textHtml("Hi <Ada>,\n\nAda wrote:\n  “see https://arxiv.org/abs/1”\n  https://papol.io/dig/1\n\n----------\n\n— Papol", "https://papol.io");
    expect(html).toContain(`<p style="margin:0 0 12px;">Hi &lt;Ada&gt;,</p>`);
    expect(html).toContain(`Ada wrote:<br>&nbsp;&nbsp;“see https://arxiv.org/abs/1”<br>&nbsp;&nbsp;${a("https://papol.io/dig/1")}</p>`);
    expect(html).toContain("<hr ");
    expect(html).toContain("— Papol</p>");
  });

  it("is under its line's name, not written out, where a line of such an email ends in it", () => {
    const html = textHtml("Grace replied in your dig on A & B.\n\n“Tight, see https://papol.io/dig/2”\n\nSee and reply: https://papol.io/paper/abc?dig=1&at=2\n\nElsewhere: https://arxiv.org/abs/1\n\n— Papol", "https://papol.io");
    expect(html).toContain(`<p style="margin:0 0 12px;">${a("https://papol.io/paper/abc?dig=1&amp;at=2", "See and reply")}</p>`);
    expect(html).not.toContain(">https://papol.io/paper");
    // An address in what someone wrote, or one that is not Papol's, is left as it was.
    expect(html).toContain(`“Tight, see ${a("https://papol.io/dig/2")}”`);
    expect(html).toContain("Elsewhere: https://arxiv.org/abs/1</p>");
  });
});
