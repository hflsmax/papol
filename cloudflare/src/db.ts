// The little that stands between the routes and D1.
//
// No ORM, no query builder: a route knows its tables, writes its SQL, and
// reads rows as plain objects. Timestamps are ISO-8601 UTC text, which is
// what SQLite stores, what the wire carries, and what every replica keeps;
// there is one format and nothing converts.

export type Row = Record<string, unknown>;

export function now(): string {
  return new Date().toISOString();
}

export function newUuid(): string {
  return crypto.randomUUID();
}

export async function one<T = Row>(db: D1Database, sql: string, ...binds: unknown[]): Promise<T | null> {
  return db.prepare(sql).bind(...binds).first<T>();
}

export async function all<T = Row>(db: D1Database, sql: string, ...binds: unknown[]): Promise<T[]> {
  const { results } = await db.prepare(sql).bind(...binds).all<T>();
  return results;
}

// D1 binds at most a hundred values to a statement, so a list that grows
// with what people keep (a nook's papers, a project's members) cannot be
// named whole in one `IN (...)`. `allIn` asks about such a list a part at
// a time, in one trip, and gives the rows of every part together: in the
// order of each part, not of the whole, so a caller that needs an order
// across the list sorts what it gets. `sql` is the statement for one part,
// given its marks ("?,?,?"); `binds` lays the part's values among the
// statement's other values, which count against the hundred too.
export const BOUND_VALUES_MAX = 100;

export async function allIn<T = Row>(
  db: D1Database, values: readonly unknown[], sql: (marks: string) => string,
  binds: (part: unknown[]) => unknown[] = (part) => part,
): Promise<T[]> {
  const unique = [...new Set(values)];
  if (!unique.length) return [];
  const size = BOUND_VALUES_MAX - binds([]).length;
  if (size < 1) throw new Error("A statement's own values leave no room for a list");
  const statements: D1PreparedStatement[] = [];
  for (let at = 0; at < unique.length; at += size) {
    const part = unique.slice(at, at + size);
    statements.push(db.prepare(sql(part.map(() => "?").join(","))).bind(...binds(part)));
  }
  if (statements.length === 1) return (await statements[0].all<T>()).results;
  return (await db.batch<T>(statements)).flatMap((result) => result.results);
}

export function statement(db: D1Database, sql: string, ...binds: unknown[]): D1PreparedStatement {
  return db.prepare(sql).bind(...binds);
}

// A list of statements, run atomically: all of them or none. This is D1's
// transaction, and the shape every write in Papol takes — read first,
// decide in code, then write once.
export async function batch(db: D1Database, statements: D1PreparedStatement[]): Promise<void> {
  if (statements.length > 0) await db.batch(statements);
}

// `INSERT INTO t (a, b) VALUES (?, ?)` from an object, keys in a stable order.
export function insert(db: D1Database, table: string, row: Row): D1PreparedStatement {
  const keys = Object.keys(row);
  const sql = `INSERT INTO ${table} (${keys.map((k) => `"${k}"`).join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`;
  return db.prepare(sql).bind(...keys.map((k) => sqlValue(row[k])));
}

// `UPDATE t SET a = ?, b = ? WHERE key = ?`.
export function update(db: D1Database, table: string, key: string, keyValue: unknown, values: Row): D1PreparedStatement {
  const keys = Object.keys(values);
  const sql = `UPDATE ${table} SET ${keys.map((k) => `"${k}" = ?`).join(", ")} WHERE "${key}" = ?`;
  return db.prepare(sql).bind(...keys.map((k) => sqlValue(values[k])), keyValue);
}

function sqlValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

// The columns of a table, in declared order, read once per isolate. The
// schema is the migration's, not a model's, so this is where a row's shape
// comes from when a whole row has to be serialized — and which of its
// columns are booleans, which SQLite keeps as 0 and 1 and the wire speaks
// as true and false.
export interface Column {
  name: string;
  boolean: boolean;
}

const columnsOf = new Map<string, Promise<Column[]>>();

export function columns(db: D1Database, table: string): Promise<Column[]> {
  let known = columnsOf.get(table);
  if (!known) {
    known = all<{ name: string; type: string }>(db, `PRAGMA table_info("${table}")`).then((rows) =>
      rows.map((r) => ({ name: r.name, boolean: r.type.toUpperCase() === "BOOLEAN" })),
    );
    columnsOf.set(table, known);
  }
  return known;
}

// D1 is one machine somewhere, and now and then it is restarted, moved or
// out of reach for a moment: a statement then fails with an error that
// says nothing was wrong with it. `steady` is the database with such a
// failure waited out. A read is asked again, a little later each time,
// since asking twice changes nothing. A write is not: D1 may have made it
// before failing, and made again it could be made twice. What still fails
// is thrown as `Unavailable`, which a route answers with a 503 and no
// word of D1's.
const TRANSIENT = [
  "internal error",
  "Network connection lost",
  "storage caused object to be reset",
  "reset because its code was updated",
  "Cannot resolve D1 DB due to transient issue",
  "Replica disconnected from primary",
];
// How long to wait before each further try of a read, in milliseconds.
const WAITS = [100, 300, 900];

export class Unavailable extends Error {
  constructor(cause: unknown) {
    super("Papol's database did not answer. Try again in a moment.", { cause });
    this.name = "Unavailable";
  }
}

export function transient(error: unknown): boolean {
  const message = String((error as Error)?.message ?? error);
  return message.startsWith("D1_") && TRANSIENT.some((sign) => message.includes(sign));
}

// A statement that only reads, by its words: one that starts as a read
// and names no way of writing. A read that merely mentions one (a column
// called "replace") is taken for a write, which costs it its second try
// and nothing else.
export function reads(sql: string): boolean {
  return /^\s*(SELECT|WITH|EXPLAIN|PRAGMA table_info)\b/i.test(sql) && !/\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/i.test(sql);
}

async function attempt<T>(work: () => Promise<T>, again: boolean, waits: readonly number[]): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    try {
      return await work();
    } catch (error) {
      if (!transient(error)) throw error;
      if (!again || tries >= waits.length) throw new Unavailable(error);
      console.warn(`D1 failed a read (try ${tries + 1}), asking again:`, error);
      await new Promise((resolve) => setTimeout(resolve, waits[tries] * (1 + Math.random())));
    }
  }
}

// The statement D1 made, behind the one handed out: D1's own `batch`
// takes only its own.
const made = new WeakMap<object, { statement: D1PreparedStatement; sql: string }>();

function steadyStatement(statement: D1PreparedStatement, sql: string, waits: readonly number[]): D1PreparedStatement {
  const again = reads(sql);
  const steadied = {
    bind: (...values: unknown[]) => steadyStatement(statement.bind(...values), sql, waits),
    first: (...args: unknown[]) => attempt(() => (statement.first as Function).apply(statement, args), again, waits),
    run: () => attempt(() => statement.run(), again, waits),
    all: () => attempt(() => statement.all(), again, waits),
    raw: (...args: unknown[]) => attempt(() => (statement.raw as Function).apply(statement, args), again, waits),
  } as unknown as D1PreparedStatement;
  made.set(steadied, { statement, sql });
  return steadied;
}

export function steady(db: D1Database, waits: readonly number[] = WAITS): D1Database {
  return {
    prepare: (sql: string) => steadyStatement(db.prepare(sql), sql, waits),
    batch: (statements: D1PreparedStatement[]) => {
      const own = statements.map((statement) => made.get(statement) ?? { statement, sql: "" });
      return attempt(() => db.batch(own.map((each) => each.statement)), own.every((each) => reads(each.sql)), waits);
    },
    exec: (sql: string) => attempt(() => db.exec(sql), false, waits),
    withSession: (...args: unknown[]) => (db.withSession as Function).apply(db, args),
    dump: () => db.dump(),
  } as unknown as D1Database;
}
