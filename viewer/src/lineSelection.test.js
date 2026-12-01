import test from 'node:test';
import assert from 'node:assert/strict';
import { lineOf } from './lineSelection.js';

// A text layer's children as pdf.js leaves them: a span for each item, and
// a <br> after the last item of each line.
function layer(names) {
  const nodes = names.map((name) => ({
    name,
    nodeName: name.startsWith('br') ? 'BR' : name === 'end' ? 'DIV' : 'SPAN',
    classList: { contains: (cls) => cls === 'search-highlight' && name === 'mark' },
  }));
  nodes.forEach((node, i) => { node.previousSibling = nodes[i - 1] ?? null; node.nextSibling = nodes[i + 1] ?? null; });
  return Object.fromEntries(nodes.map((node) => [node.name, node]));
}

test('a line runs from one line end to the next', () => {
  const at = layer(['a', 'b', 'br', 'c', 'd', 'e', 'br2', 'f']);
  const line = lineOf(at.d);
  assert.equal(line.first.name, 'c');
  assert.equal(line.last.name, 'e');
});

test('the first and last lines end with the layer', () => {
  const at = layer(['a', 'b', 'br', 'c']);
  assert.deepEqual([lineOf(at.a).first.name, lineOf(at.a).last.name], ['a', 'b']);
  assert.deepEqual([lineOf(at.c).first.name, lineOf(at.c).last.name], ['c', 'c']);
});

test('what else is laid in the layer is in no line', () => {
  // WebKit's end-of-content block is moved beside the word last reached,
  // and search highlights follow the last line.
  const at = layer(['a', 'br', 'b', 'end', 'c', 'mark']);
  assert.deepEqual([lineOf(at.b).first.name, lineOf(at.b).last.name], ['b', 'b']);
  assert.deepEqual([lineOf(at.c).first.name, lineOf(at.c).last.name], ['c', 'c']);
  assert.equal(lineOf(at.mark), null);
  assert.equal(lineOf(null), null);
});
