import test from 'node:test';
import assert from 'node:assert/strict';

import { count, money, NOBODY, seconds, serviceRows, usageSums, userRows } from './adminUsage.js';

const row = (service, operation, numbers = {}) => ({ service, operation, calls: 1, failures: 0, throttled: 0, units: 0, input_tokens: 0, output_tokens: 0, cost_micros: 0, ...numbers });

test('a cost reads in dollars, a trace of one as less than a cent', () => {
  assert.equal(money(0), '—');
  assert.equal(money(null), '—');
  assert.equal(money(4_000), '<$0.01');
  assert.equal(money(420_000), '$0.42');
  assert.equal(money(1_204_000_000), '$1,204.00');
});

test('a count is short enough for a column', () => {
  assert.equal(count(0), '—');
  assert.equal(count(950), '950');
  assert.equal(count(12_400), '12.4k');
  assert.equal(count(412_000), '412k');
  assert.equal(count(3_100_000), '3.1M');
});

test("a browser's time reads in seconds and minutes", () => {
  assert.equal(seconds(0), '—');
  assert.equal(seconds(840), '0.8s');
  assert.equal(seconds(42_000), '42s');
  assert.equal(seconds(185_000), '3m 05s');
});

const USAGE = [
  row('anthropic', 'reading_aids', { input_tokens: 40_000, output_tokens: 9_000, cost_micros: 340_000 }),
  row('google_ocr', 'read_pages', { calls: 2, units: 24, cost_micros: 36_000 }),
  row('browser', 'capture_webpage', { calls: 3, units: 21_000, cost_micros: 525 }),
  row('resend', 'email', { calls: 0, units: 5 }),
  row('resend', 'send', { calls: 4, failures: 1, throttled: 1 }),
  row('crossref', 'search', { calls: 30 }),
  row('openalex', 'search', { calls: 6, failures: 2, throttled: 2 }),
  row('datacite', 'lookup', { calls: 2 }),
  row('crossref', 'citation_search', { calls: 9 }),
  row('openalex', 'citation_lookup', { calls: 4 }),
  row('link_preview', 'YouTube', { calls: 7 }),
];

test('usage sums into the columns the panel shows', () => {
  assert.deepEqual(usageSums(USAGE), {
    tokens: 49_000, input_tokens: 40_000, output_tokens: 9_000, ocr_pages: 24, browser_ms: 21_000, captures: 3, emails: 5,
    lookups: 51, citations: 13, previews: 7, calls: 68, failures: 3, throttled: 3, cost_micros: 376_525,
  });
});

const REPORT = {
  services: [
    { key: 'anthropic', label: 'Claude', unit: null, configured: true },
    { key: 'google_ocr', label: 'Google Document AI', unit: 'pages', configured: false },
    { key: 'browser', label: 'Cloudflare Browser Rendering', unit: 'browser ms', configured: true },
    { key: 'resend', label: 'Resend', unit: 'emails', configured: true },
    { key: 'datacite', label: 'DataCite', unit: null, configured: true },
  ],
  totals: USAGE,
  users: [
    { user: { uuid: 'u1', display_name: 'Ana', email: 'ana@example.test', affiliation: null, is_admin: true, closed: false }, usage: USAGE.slice(0, 2) },
    { user: null, usage: USAGE.slice(4, 5) },
  ],
};

test("a user is one row, and what is nobody's is one too", () => {
  const [ana, nobody] = userRows(REPORT);
  assert.deepEqual([ana.display_name, ana.is_admin, ana.nobody, ana.tokens, ana.ocr_pages, ana.cost_micros], ['Ana', true, false, 49_000, 24, 376_000]);
  assert.deepEqual([nobody.display_name, nobody.uuid, nobody.nobody, nobody.calls, nobody.throttled], [NOBODY, '', true, 4, 1]);
});

test('a service is one row with what its units came to and what was asked of it', () => {
  const rows = serviceRows(REPORT);
  assert.deepEqual(rows.map((r) => [r.key, r.used, r.calls, r.failures, r.throttled, r.asked]), [
    ['anthropic', '40k in, 9k out', 1, 0, 0, 'reading aids 1'],
    ['google_ocr', '24 pages', 2, 0, 0, 'read pages 2'],
    ['browser', '21s', 3, 0, 0, 'capture webpage 3'],
    ['resend', '5 emails', 4, 1, 1, 'send 4'],
    ['datacite', '—', 2, 0, 0, 'lookup 2'],
  ]);
});
