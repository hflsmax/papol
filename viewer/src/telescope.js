// A telescope: where a clip of a named rule lands when the reader asks for it at a
// mention (Cmd-click): under the line the name is on, its left edge at the
// name's, at the size the rule is printed — so it reads as the page does —
// and above the line where the page ends too soon under it. Fractions of
// the mention's page, as a clip's frame is kept; the rule's box is
// fractions of its own page, whose size may differ.

const GAP = 0.006;
const EDGE = 0.02;

// A figure or a table kept at its mention (`most`) is made smaller, whole,
// until it is no taller than that much of the page: at its printed size it
// would cover the page it was brought to, and reach past its foot.
export const KEPT_FLOAT = 0.4;

export function telescopeFrame(mention, rule, sizes = {}, most = null) {
  const across = sizes.rule?.width && sizes.mention?.width ? sizes.rule.width / sizes.mention.width : 1;
  const down = sizes.rule?.height && sizes.mention?.height ? sizes.rule.height / sizes.mention.height : 1;
  const wide = rule.w * across;
  const tall = rule.h * down;
  // Too wide for the page, it is made smaller whole too, never cut or squeezed.
  const fit = Math.min(1, (1 - 2 * EDGE) / wide, most ? most / tall : 1);
  const w = most ? wide * fit : Math.min(1 - 2 * EDGE, wide);
  const h = most ? tall * fit : tall;
  const x = Math.max(EDGE, Math.min(mention.x, 1 - EDGE - w));
  let y = mention.y + mention.h + GAP;
  if (y + h > 1 - EDGE / 2) y = mention.y - GAP - h;
  return { x, y: Math.max(EDGE / 2, y), w, h };
}

// Whether a point is in the gap between a mention and its telescope, or
// between one of its rules and the next: the way from the name to a rule,
// on which the pointer still holds the telescope. `frames` are the rules'
// frames; all are fractions of the mention's page.
export function telescopeHolds(mention, frames, x, y) {
  const stack = [mention, ...frames].sort((a, b) => a.y - b.y);
  return stack.some((upper, i) => {
    const lower = stack[i + 1];
    return !!lower
      && y >= upper.y + upper.h && y <= lower.y
      && x >= Math.min(upper.x, lower.x) && x <= Math.max(upper.x + upper.w, lower.x + lower.w);
  });
}
