// How the admin's Usage panel reads the report of what Papol asked of the
// services outside it (cloudflare/src/usage.ts): the sums of a service,
// one row a user, and the words for a cost and a count.

const sum = (rows, field) => rows.reduce((total, row) => total + (Number(row[field]) || 0), 0);

// "—" for none, "<$0.01" for a trace, "$0.42", "$1,204.00". A cost arrives
// in millionths of a dollar.
export function money(micros) {
  const dollars = (Number(micros) || 0) / 1_000_000;
  if (dollars <= 0) return '—';
  if (dollars < 0.01) return '<$0.01';
  return `$${dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// "—" for none, "950", "12.4k", "3.1M": short, to sit in a column.
export function count(n) {
  const value = Number(n) || 0;
  if (value <= 0) return '—';
  if (value < 1000) return String(Math.round(value));
  const [scaled, letter] = value < 1_000_000 ? [value / 1000, 'k'] : [value / 1_000_000, 'M'];
  return `${scaled >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10}${letter}`;
}

// "—", "0.8s", "42s", "3m 05s": a browser's time, which arrives in milliseconds.
export function seconds(ms) {
  const value = Number(ms) || 0;
  if (value <= 0) return '—';
  if (value < 10_000) return `${Math.round(value / 100) / 10}s`;
  const s = Math.round(value / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

const of = (rows, service, operation) => rows.filter((row) => row.service === service && (!operation || row.operation === operation));

const cited = (row) => row.operation.startsWith('citation_');

// What a list of usage rows comes to, in the columns the panel shows.
// Emails are counted where they were sent, apart from the requests that
// sent them.
export function usageSums(rows) {
  const lookups = [...of(rows, 'crossref'), ...of(rows, 'openalex'), ...of(rows, 'datacite')];
  return {
    tokens: sum(of(rows, 'anthropic'), 'input_tokens') + sum(of(rows, 'anthropic'), 'output_tokens'),
    input_tokens: sum(of(rows, 'anthropic'), 'input_tokens'),
    output_tokens: sum(of(rows, 'anthropic'), 'output_tokens'),
    ocr_pages: sum(of(rows, 'google_ocr'), 'units'),
    browser_ms: sum(of(rows, 'browser'), 'units'),
    captures: sum(of(rows, 'browser'), 'calls'),
    emails: sum(of(rows, 'resend', 'email'), 'units'),
    lookups: sum(lookups, 'calls'),
    // Those of them that asked about a citation a reader opened
    // ("citation_search"), apart from a paper's own details. What was asked
    // before the two were told apart ("search", "lookup") is not among them.
    citations: sum(lookups.filter(cited), 'calls'),
    previews: sum(of(rows, 'link_preview'), 'calls'),
    calls: sum(rows, 'calls'),
    failures: sum(rows, 'failures'),
    throttled: sum(rows, 'throttled'),
    cost_micros: sum(rows, 'cost_micros'),
  };
}

// What is nobody's: a reader not signed in, and Papol's own work.
export const NOBODY = 'Nobody signed in';

// One row a user, with their sums, for a table that sorts.
export function userRows(report) {
  return report.users.map(({ user, usage }) => ({
    uuid: user?.uuid ?? '', display_name: user?.display_name ?? NOBODY, email: user?.email ?? null,
    affiliation: user?.affiliation ?? null, is_admin: Boolean(user?.is_admin), closed: Boolean(user?.closed), nobody: !user,
    ...usageSums(usage),
  }));
}

// One row a service, in the report's order, with what was asked of it:
// what its units came to, in words, and each thing asked with its calls.
export function serviceRows(report) {
  return report.services.map((service) => {
    const rows = of(report.totals, service.key);
    const sums = usageSums(rows);
    const units = sum(rows, 'units');
    let used = '—';
    if (service.key === 'anthropic') used = sums.tokens ? `${count(sums.input_tokens)} in, ${count(sums.output_tokens)} out` : '—';
    else if (service.key === 'browser') used = seconds(sums.browser_ms);
    else if (service.unit && units) used = `${count(units)} ${service.unit}`;
    return {
      ...service, used, calls: sums.calls, failures: sums.failures, throttled: sums.throttled, cost_micros: sums.cost_micros,
      asked: rows.filter((row) => Number(row.calls) > 0).map((row) => `${row.operation.replace(/_/g, ' ')} ${count(row.calls)}`).join(' · '),
    };
  });
}
