// The schema's own guarantees, checked against the migrated database.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { register } from "./helpers";

// A column as an index or a constraint names it: its name alone.
const column = (named: string) => named.trim().replace(/\s+(ASC|DESC|COLLATE\s+\w+)\b/gi, "").replace(/"/g, "");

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
    return results.flatMap(({ tbl, sql }) => {
      // The columns and constraints, one to a line, without the comments
      // sqlite_master keeps or the CREATE TABLE they are wrapped in.
      const body = sql.replace(/--.*$/gm, "").replace(/^[^(]*\(/, "");
      return [
        ...[...body.matchAll(/(?:PRIMARY KEY|UNIQUE)\s*\(([^()]+)\)/gi)].map((m) => m[1].split(",").map(column)),
        ...[...body.matchAll(/(?:^|,)\s*"?(\w+)"?\s[^,\n]*\b(?:PRIMARY KEY|UNIQUE)\b(?!\s*\()/gim)]
          .filter((m) => !/^(CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK)$/i.test(m[1])).map((m) => [m[1]]),
      ].map((columns) => ({ tbl, columns }));
    });
  }

  // The indexes made with CREATE INDEX that hold every row, each as its
  // columns in order. A partial one answers only for its own rows, and one
  // on an expression names no column: both are left out.
  async function wholeIndexes(): Promise<{ tbl: string; name: string; unique: boolean; columns: string[] }[]> {
    const { results } = await env.DB.prepare(
      "SELECT tbl_name AS tbl, name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL",
    ).all<{ tbl: string; name: string; sql: string }>();
    return results.filter((row) => !/\)\s*WHERE\b/i.test(row.sql))
      .map((row) => ({ tbl: row.tbl, name: row.name, unique: /^CREATE\s+UNIQUE/i.test(row.sql), columns: row.sql.match(/\(([^()]+)\)\s*$/)?.[1].split(",").map(column) ?? [] }))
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
    const made = await wholeIndexes();
    const plain = made.filter((index) => !index.unique);
    const others = [...(await constraints()).map((c) => ({ ...c, name: "", unique: true })), ...made];
    const again = plain.filter((index) => others.some((other) => other !== index && other.tbl === index.tbl
      && other.columns.length >= index.columns.length && index.columns.every((name, i) => other.columns[i] === name)
      && (other.columns.length > index.columns.length || other.unique || other.name < index.name)));
    expect(plain.length).toBeGreaterThan(40);
    expect(again.map((index) => `${index.tbl}.${index.name}`)).toEqual([]);
  });

  // Times sort as text only when they are all written one way. Migration
  // 0074 writes again, as the same instant in the Worker's form, whatever
  // form a row held, and leaves alone what was never a time.
  it("writes every time in one form", async () => {
    const forms: [string | number, string | number][] = [
      ["2026-03-04 05:06:07", "2026-03-04T05:06:07.000Z"],
      ["2026-03-04T05:06:07", "2026-03-04T05:06:07.000Z"],
      ["2026-03-04 05:06:07.891234", "2026-03-04T05:06:07.891Z"],
      ["2026-03-04T07:06:07.891234+02:00", "2026-03-04T05:06:07.891Z"],
      ["2026-03-04T05:06:07.891Z", "2026-03-04T05:06:07.891Z"],
      ["now", "now"], ["05:06:07", "05:06:07"], ["", ""], ["not a time", "not a time"], [2460000.5, 2460000.5],
    ];
    const reader = await register();
    const tokens = forms.map(() => crypto.randomUUID());
    await env.DB.batch(forms.map(([held], i) => env.DB.prepare(
      "INSERT INTO password_resets (token_hash, user_uuid, created_at, expires_at) VALUES (?, ?, ?, ?)").bind(tokens[i], reader.uuid, held, held)));
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0074_"))!;
    await env.DB.batch(migration.queries.filter((q) => /^UPDATE password_resets\b/.test(q)).map((q) => env.DB.prepare(q)));
    const { results } = await env.DB.prepare(
      `SELECT token_hash, created_at, expires_at FROM password_resets WHERE token_hash IN (${tokens.map(() => "?").join(",")})`,
    ).bind(...tokens).all<{ token_hash: string; created_at: string | number; expires_at: string | number }>();
    const after = new Map(results.map((r) => [r.token_hash, r]));
    expect(tokens.map((t) => after.get(t)!.created_at)).toEqual(forms.map(([, written]) => written));
    expect(tokens.map((t) => after.get(t)!.expires_at)).toEqual(forms.map(([, written]) => written));
    await env.DB.prepare(`DELETE FROM password_resets WHERE token_hash IN (${tokens.map(() => "?").join(",")})`).bind(...tokens).run();
  });

  // And every DATETIME column is one the migration writes again.
  it("leaves no column of times out of that", async () => {
    const { results } = await env.DB.prepare(
      `SELECT m.name AS tbl, p.name AS col FROM sqlite_master m JOIN pragma_table_info(m.name) p
       WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND m.name != 'd1_migrations'
         AND upper(p.type) IN ('DATETIME', 'TIMESTAMP')`,
    ).all<{ tbl: string; col: string }>();
    const written = new Set(env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0074_"))!.queries.map((q) => q.match(/^UPDATE (\w+) SET "?(\w+)/)?.slice(1).join(".")));
    // A table made since then has only ever held times in the one form.
    const since = new Set(env.TEST_MIGRATIONS.filter((m) => m.name > "0074_").flatMap((m) => m.queries.map((q) => q.match(/^CREATE TABLE "?(\w+)/)?.[1])));
    // As has a column added since.
    const added = new Set(env.TEST_MIGRATIONS.filter((m) => m.name > "0074_").flatMap((m) => m.queries.map((q) => q.match(/^ALTER TABLE "?(\w+)"? ADD COLUMN "?(\w+)/)?.slice(1).join("."))));
    expect(results.length).toBeGreaterThan(80);
    expect(results.map((r) => `${r.tbl}.${r.col}`).filter((name) => !written.has(name) && !since.has(name.split(".")[0]) && !added.has(name))).toEqual([]);
  });
});
