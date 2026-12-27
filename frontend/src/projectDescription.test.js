import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// What a project is about rides the bar: quiet under its name, on as many
// lines as it takes, a keeper writing it in place, any other member reading it, none showing
// nothing.
const page = readFileSync(new URL('./components/ProjectPage.jsx', import.meta.url), 'utf8');
const about = page.slice(page.indexOf('function ProjectDescription'), page.indexOf('function ProjectTitle'));
const styles = readFileSync(new URL('../../shared/applicationStyles.js', import.meta.url), 'utf8');

test('the description sits under the name in the bar on the web and in the toolbar on the Mac', () => {
  const line = String.raw`<div className="project-title-line">\s*\{title\}\s*<\/div>\s*\{about\}\s*<\/div>`;
  assert.match(page, new RegExp(String.raw`<div className="project-title-row">\s*` + line));
  assert.match(page, new RegExp(String.raw`<div className="project-toolbar talk-host" data-toolbar-title>\s*` + line));
  assert.match(styles, /\.project-title-row \{ display: flex; flex-direction: column;/);
  assert.doesNotMatch(page, /\{about\}\s*\{tabs\}/);
});

test('a keeper writes it in place, named only by its placeholder', () => {
  assert.match(about, /if \(!project\.is_keeper\) return saved \? <p className="project-description" title=\{oneLine \? saved : undefined\}>\{saved\}<\/p> : null;/);
  assert.match(about, /className="project-description project-description-input"/);
  assert.match(about, /placeholder="Description"/);
  assert.match(about, /maxLength=\{appLimits\.text\.project_description\}/);
  assert.match(about, /onBlur=\{keep\}/);
  assert.match(about, /e\.key === 'Escape'/);
});

test('it is on as many lines as its words take, level with the name, under a smaller name', () => {
  const rule = styles.match(/\n\.project-description \{[^}]*\}/)[0];
  assert.match(rule, /margin: 0 0 0 calc\(-1 \* var\(--space-2\)\); padding: 0 var\(--space-2\);/);
  assert.match(rule, /overflow-wrap: anywhere;/);
  assert.doesNotMatch(rule, /nowrap|ellipsis/);
  assert.match(styles, /#way-slot \.project-title \{ font-size: var\(--fs-2xl\);/);
});

test("a keeper's box is as tall as its words, which stay one line of text", () => {
  assert.match(about, /const Field = oneLine \? 'input' : 'textarea';/);
  assert.match(about, /<div className="project-description-sizer" data-value=\{text \|\| 'Description'\}>\{field\}<\/div>/);
  assert.match(about, /e\.target\.value\.replace\(\/\\s\*\\n\\s\*\/g, ' '\)/);
  assert.match(about, /if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\); e\.currentTarget\.blur\(\); \}/);
  assert.match(styles, /\.project-description-sizer::after \{ content: attr\(data-value\) ' '; visibility: hidden;[^}]*white-space: pre-wrap; overflow-wrap: anywhere; \}/);
  assert.match(styles, /\.project-description-sizer::after, \.project-description-sizer > \.project-description \{ grid-area: 1 \/ 1;/);
});

test('the page starts close under it', () => {
  assert.match(styles, /\.way-bar:has\(\.project-description\) \{ margin-bottom: var\(--space-3\); \}/);
});

test("in the Mac's toolbar, one line tall, it is one line", () => {
  assert.match(page, /<ProjectDescription project=\{project\} oneLine=\{DESKTOP\}/);
  assert.match(styles, /\.project-toolbar \.project-description \{[^}]*text-overflow: ellipsis; white-space: nowrap; \}/);
});

test('on the Mac the three views sit over the list, as on the web, not in the toolbar', () => {
  assert.match(page, /\{seats\}\s*<\/InToolbar>\s*\{tabs\}/);
  assert.doesNotMatch(styles, /\.desktop-toolbar \.project-tabs/);
});
