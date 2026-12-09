// The schema's own guarantees, checked against the migrated database.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("the schema", () => {
  // What each table's own constraints index: SQLite keeps an index for a
  // primary key and for every UNIQUE constraint, and D1 refuses
  // pragma_index_list, so they are read from the CREATE TABLE statement,
  // each as its columns in order.
  async function constraints(): Promise<{ tbl: string; columns: string[] }[]> {
    const { results } = await env.DB.prepare(
      `SELECT name AS tbl, sql FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name != 'd1_migrations'`,
    ).all<{ tbl: string; sql: string }>();
    return results.flatMap(({ tbl, sql }) => [
      ...[...sql.matchAll(/(?:PRIMARY KEY|UNIQUE)\s*\(([^()]+)\)/g)].map((m) => m[1].split(",").map((c) => c.trim().replace(/"/g, ""))),
      ...[...sql.matchAll(/^\s*"?(\w+)"?\s[^,\n]*\bPRIMARY KEY\b/gm)].map((m) => [m[1]]),
    ].map((columns) => ({ tbl, columns })));
  }

  // The plain indexes: each CREATE INDEX that is neither UNIQUE nor
  // partial, as its columns in order. One on an expression is left out.
  async function plainIndexes(): Promise<{ tbl: string; name: string; columns: string[] }[]> {
    const { results } = await env.DB.prepare(
      "SELECT tbl_name AS tbl, name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL",
    ).all<{ tbl: string; name: string; sql: string }>();
    return results.filter((row) => !/^CREATE UNIQUE|\)\s*WHERE\b/i.test(row.sql))
      .map((row) => ({ tbl: row.tbl, name: row.name, columns: row.sql.match(/\(([^()]+)\)\s*$/)?.[1].split(",").map((c) => c.trim().replace(/"/g, "")) ?? [] }))
      .filter((row) => row.columns.length);
  }

  // A foreign key column without an index makes every delete of a parent
  // row scan the whole child table: dropping paper_references once read
  // 9.6 million rows of paper_citations (migration 0004). An index serves
  // when the column is the first it names, whether it was made with CREATE
  // INDEX or comes with a primary key or a UNIQUE constraint.
  it("indexes every foreign key column", async () => {
    const { results: keys } = await env.DB.prepare(
      `SELECT m.name AS child, p."from" AS column FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) p
       WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '\\_cf\\_%' ESCAPE '\\'`,
    ).all<{ child: string; column: string }>();
    const { results: indexes } = await env.DB.prepare(
      "SELECT tbl_name AS tbl, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL",
    ).all<{ tbl: string; sql: string }>();
    const indexed = new Set([
      ...indexes.map((row) => `${row.tbl}.${row.sql.match(/\(\s*"?(\w+)/)?.[1]}`),
      ...(await constraints()).map((c) => `${c.tbl}.${c.columns[0]}`),
    ]);
    expect(keys.length).toBeGreaterThan(20);
    expect(keys.map((k) => `${k.child}.${k.column}`).filter((key) => !indexed.has(key))).toEqual([]);
  });

  // An index is written on every write to its table. One whose columns
  // are the first columns of a primary key, a UNIQUE constraint or a
  // longer index answers nothing that one does not (migration 0073).
  it("keeps no index that another already is", async () => {
    const plain = await plainIndexes();
    const others = [...(await constraints()).map((c) => ({ ...c, name: "a constraint" })), ...plain];
    const again = plain.filter((index) => others.some((other) => other !== index && other.tbl === index.tbl
      && other.columns.length >= index.columns.length && index.columns.every((column, i) => other.columns[i] === column)
      && (other.columns.length > index.columns.length || other.name === "a constraint" || other.name < index.name)));
    expect(plain.length).toBeGreaterThan(40);
    expect(again.map((index) => `${index.tbl}.${index.name}`)).toEqual([]);
  });

  // Times sort as text only when they are all written one way (migration
  // 0074): whatever form a row held, it is the same instant in the form
  // the Worker writes.
  it("writes every time in one form", async () => {
    const forms = ["2026-03-04 05:06:07", "2026-03-04T05:06:07", "2026-03-04T05:06:07.891234", "2026-03-04T05:06:07.891234+00:00", "2026-03-04T05:06:07.891Z"];
    const { results } = await env.DB.prepare(
      `SELECT ${forms.map((_, i) => `strftime('%Y-%m-%dT%H:%M:%fZ', ?${i + 1}) AS f${i}`).join(", ")}`,
    ).bind(...forms).all<Record<string, string>>();
    expect(Object.values(results[0])).toEqual(["2026-03-04T05:06:07.000Z", "2026-03-04T05:06:07.000Z", "2026-03-04T05:06:07.891Z", "2026-03-04T05:06:07.891Z", "2026-03-04T05:06:07.891Z"]);
    expect(new Date(Date.parse("2026-03-04T05:06:07.891Z")).toISOString()).toBe(results[0].f4);
  });
});
