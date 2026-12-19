// The database with D1's passing failures waited out (src/db.ts): a read
// is asked again, a write is not, and what still fails is a 503 that
// says nothing of D1.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { reads, steady, transient, Unavailable } from "../src/db";
import { Router } from "../src/http";

const INTERNAL = "D1_ERROR: internal error; reference = e_fPYqxG_43e54ee8fc7d4090b1d232eb51ee0b2e";

// D1 itself, failing the first `failures` askings.
function failing(failures: number, message = INTERNAL) {
  const asked = { times: 0 };
  const fail = <T>(work: () => Promise<T>) => {
    asked.times += 1;
    if (asked.times <= failures) return Promise.reject(new Error(message));
    return work();
  };
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => ({
    bind: (...values: unknown[]) => wrap(statement.bind(...values)),
    first: (...args: any[]) => fail(() => (statement.first as Function).apply(statement, args)),
    run: () => fail(() => statement.run()),
    all: () => fail(() => statement.all()),
    raw: (...args: any[]) => fail(() => (statement.raw as Function).apply(statement, args)),
    statement,
  }) as unknown as D1PreparedStatement;
  const db = {
    prepare: (sql: string) => wrap(env.DB.prepare(sql)),
    batch: (statements: any[]) => fail(() => env.DB.batch(statements.map((each) => each.statement))),
  } as unknown as D1Database;
  return { db: steady(db, [1, 1, 1]), asked };
}

describe("a database that fails in passing", () => {
  it("knows D1's passing failures from a statement's own", () => {
    expect(transient(new Error(INTERNAL))).toBe(true);
    expect(transient(new Error("D1_ERROR: Network connection lost."))).toBe(true);
    expect(transient(new Error("D1_ERROR: UNIQUE constraint failed: users.email: SQLITE_CONSTRAINT"))).toBe(false);
    expect(transient(new Error("internal error"))).toBe(false);
  });

  it("knows a read from a write", () => {
    expect(reads("SELECT updated_at FROM users WHERE uuid = ?")).toBe(true);
    expect(reads("  with a AS (SELECT 1) SELECT * FROM a")).toBe(true);
    expect(reads("UPDATE users SET email = ?")).toBe(false);
    expect(reads("WITH a AS (SELECT 1) INSERT INTO t SELECT * FROM a")).toBe(false);
    expect(reads("INSERT INTO t VALUES (1) RETURNING *")).toBe(false);
  });

  it("asks a read again until it is answered", async () => {
    const { db, asked } = failing(2);
    expect(await db.prepare("SELECT ? AS n").bind(7).first("n")).toBe(7);
    expect(asked.times).toBe(3);
  });

  it("asks a batch of reads again, and gives each its rows", async () => {
    const { db, asked } = failing(1);
    const results = await db.batch<{ n: number }>([db.prepare("SELECT 1 AS n"), db.prepare("SELECT ? AS n").bind(2)]);
    expect(results.map((result) => result.results[0].n)).toEqual([1, 2]);
    expect(asked.times).toBe(2);
  });

  it("gives up on a read that is never answered", async () => {
    const { db, asked } = failing(9);
    await expect(db.prepare("SELECT 1").all()).rejects.toBeInstanceOf(Unavailable);
    expect(asked.times).toBe(4);
  });

  it("does not make a write twice", async () => {
    const one = failing(1);
    await expect(one.db.prepare("DELETE FROM settings WHERE key = ?").bind("none").run()).rejects.toBeInstanceOf(Unavailable);
    expect(one.asked.times).toBe(1);
    const several = failing(1);
    await expect(several.db.batch([several.db.prepare("SELECT 1"), several.db.prepare("DELETE FROM settings WHERE key = ?").bind("none")])).rejects.toBeInstanceOf(Unavailable);
    expect(several.asked.times).toBe(1);
  });

  it("throws a statement's own failure as it is", async () => {
    const { db, asked } = failing(1, "D1_ERROR: no such table: nothing: SQLITE_ERROR");
    await expect(db.prepare("SELECT * FROM nothing").all()).rejects.toThrow("no such table");
    expect(asked.times).toBe(1);
  });

  it("answers 503, without D1's words, when the database does not answer", async () => {
    const { db } = failing(1);
    const router = new Router().on("POST", "/api/thing", async () => {
      await db.prepare("DELETE FROM settings WHERE key = ?").bind("none").run();
      return new Response("done");
    });
    const response = await router.handle(new Request("https://papol.test/api/thing", { method: "POST" }), env);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ detail: "Papol's database did not answer. Try again in a moment." });
  });
});
