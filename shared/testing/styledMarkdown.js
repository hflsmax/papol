// The looks the writing box draws over Markdown (markdownStyled.js), written
// out as markup so a test can read them as the page would show them: the
// words in order, each look a span around its own.
import { markdownMarks } from '../markdownStyled.js';

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function styledMarkdown(text, names, options) {
  const marks = markdownMarks(text, names, options);
  let next = 0;
  const draw = (from, to) => {
    let out = '';
    let at = from;
    while (next < marks.length && marks[next].from < to) {
      const mark = marks[next++];
      out += `${escape(text.slice(at, mark.from))}<span class="${mark.cls}">${mark.show != null ? escape(mark.show) : draw(mark.from, mark.to)}</span>`;
      at = mark.to;
    }
    return out + escape(text.slice(at, to));
  };
  return draw(0, text.length);
}
