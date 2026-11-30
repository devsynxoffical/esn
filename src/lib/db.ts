import mysql from "mysql2/promise";

/**
 * MySQL / MariaDB access layer.
 *
 * Queries are written with numbered placeholders ($1, $2 ...) and converted here to
 * MySQL "?" placeholders, so the same parameter can be used more than once.
 * Arrays expand to comma lists, so `id IN ($1)` works with an array parameter.
 *
 * Type mapping: DECIMAL -> number, BIGINT -> number, DATE -> 'YYYY-MM-DD' string,
 * DATETIME -> Date (stored in UTC), TINYINT(1) / BOOLEAN -> true / false.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export type Result = { rows: Row[]; affectedRows: number; insertId: number };

export interface Db {
  query(sql: string, params?: unknown[]): Promise<Result>;
}

/** Convert $1..$n placeholders (outside string literals) to "?" and order the values. */
export function toMysql(sql: string, params: unknown[]): [string, unknown[]] {
  if (!params.length && !sql.includes("$")) return [sql, []];
  let out = "";
  const values: unknown[] = [];
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      out += ch;
      if (ch === "\\") {
        out += sql[++i] ?? "";
      } else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === "$" && /[0-9]/.test(sql[i + 1] ?? "")) {
      let j = i + 1;
      while (j < sql.length && /[0-9]/.test(sql[j])) j++;
      const n = Number(sql.slice(i + 1, j));
      if (n < 1 || n > params.length) throw new Error(`SQL parameter $${n} has no value`);
      const v = params[n - 1];
      if (Array.isArray(v) && v.length === 0) {
        out += "NULL"; // `x IN (NULL)` matches nothing
      } else {
        out += "?";
        values.push(v === undefined ? null : v);
      }
      i = j - 1;
      continue;
    }
    if (ch === "?") throw new Error("Use $1, $2 ... placeholders, not ?");
    out += ch;
  }
  return [out, values];
}

function wrap(raw: unknown): Result {
  if (Array.isArray(raw)) return { rows: raw as Row[], affectedRows: 0, insertId: 0 };
  const h = raw as { affectedRows?: number; insertId?: number };
  return { rows: [], affectedRows: h.affectedRows ?? 0, insertId: Number(h.insertId ?? 0) };
}

/** A pooled connection used for one transaction. */
export class Tx implements Db {
  private locks: string[] = [];
  constructor(readonly conn: mysql.PoolConnection) {}
  async query(sql: string, params: unknown[] = []): Promise<Result> {
    const [s, v] = toMysql(sql, params);
    const [raw] = await this.conn.query({ sql: s, values: v });
    return wrap(raw);
  }
  /** Named lock held until the transaction ends (serializes tree and money changes). */
  async lock(name: string) {
    const key = `${dbName()}:${name}`.slice(0, 64);
    if (this.locks.includes(key)) return;
    const [rows] = await this.conn.query({ sql: "SELECT GET_LOCK(?, 120) AS ok", values: [key] });
    if (Number((rows as Row[])[0]?.ok) !== 1) throw new UserError("The system is busy. Please try again in a moment.");
    this.locks.push(key);
  }
  async releaseLocks() {
    for (const k of this.locks.splice(0)) await this.conn.query({ sql: "SELECT RELEASE_LOCK(?)", values: [k] }).catch(() => {});
  }
}

class PoolDb implements Db {
  constructor(readonly p: mysql.Pool) {}
  async query(sql: string, params: unknown[] = []): Promise<Result> {
    const [s, v] = toMysql(sql, params);
    const [raw] = await this.p.query({ sql: s, values: v });
    return wrap(raw);
  }
  async end() {
    await this.p.end();
    g.__esnPool = undefined;
  }
}

type Conf = { host: string; port: number; user: string; password: string; database: string; socketPath?: string };

export function dbConfig(): Conf {
  // Railway MySQL: MYSQL_URL / MYSQLHOST ... are added when you reference the MySQL service variables.
  const url = [process.env.DATABASE_URL, process.env.MYSQL_URL, process.env.MYSQL_PRIVATE_URL].find((u) =>
    /^(mysql|mariadb)/.test(u || ""),
  );
  if (!process.env.DB_NAME && !process.env.DB_USER && process.env.MYSQLHOST && !url) {
    return {
      host: process.env.MYSQLHOST,
      port: Number(process.env.MYSQLPORT || 3306),
      user: process.env.MYSQLUSER || "root",
      password: process.env.MYSQLPASSWORD || "",
      database: process.env.MYSQLDATABASE || "railway",
    };
  }
  if (process.env.DB_NAME || process.env.DB_USER) {
    return {
      host: process.env.DB_HOST || "localhost",
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || "",
      password: process.env.DB_PASSWORD || "",
      database: process.env.DB_NAME || "",
      socketPath: process.env.DB_SOCKET || undefined,
    };
  }
  if (url && /^mysql|^mariadb/.test(url)) {
    const u = new URL(url);
    return {
      host: u.hostname,
      port: Number(u.port || 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: decodeURIComponent(u.pathname.replace(/^\//, "")),
    };
  }
  throw new Error(
    "DB_NAME is not set. Add DB_HOST, DB_NAME, DB_USER and DB_PASSWORD (or MYSQL_URL on Railway) to the environment variables.",
  );
}

const dbName = () => dbConfig().database;

const g = globalThis as unknown as { __esnPool?: PoolDb };

function rawPool(): mysql.Pool {
  return pool().p;
}

export function pool(): PoolDb {
  if (!g.__esnPool) {
    const c = dbConfig();
    if (!c.database || !c.user) throw new Error("DB_NAME is not set. Add your MySQL database details to the .env file.");
    // MySQL 8 "caching_sha2_password" needs the server key on the first plain TCP login.
    // Safe to fetch when the database runs on the same machine (cPanel: localhost).
    // Also safe on Railway's private network (*.railway.internal), which never leaves Railway.
    const local =
      !!c.socketPath ||
      ["localhost", "127.0.0.1", "::1"].includes(c.host) ||
      c.host.endsWith(".railway.internal") ||
      process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === "true";
    const p = mysql.createPool({
      ...c,
      allowPublicKeyRetrieval: local,
      connectionLimit: Number(process.env.DB_POOL_MAX || 5),
      waitForConnections: true,
      charset: "utf8mb4_unicode_ci",
      timezone: "Z",
      dateStrings: ["DATE"],
      decimalNumbers: true,
      supportBigNumbers: true,
      enableKeepAlive: true,
      typeCast(field, next) {
        if (field.type === "TINY" && field.length === 1) {
          const v = field.string();
          return v === null ? null : v === "1";
        }
        return next();
      },
    });
    // Every connection works in UTC; allow deep trees in recursive queries (MySQL 8 setting, ignored on MariaDB).
    p.pool.on("connection", (conn) => {
      conn.query("SET time_zone = '+00:00'");
      conn.query("SET SESSION cte_max_recursion_depth = 1000000", () => {});
    });
    g.__esnPool = new PoolDb(p);
  }
  return g.__esnPool;
}

export async function q<T = Row>(sql: string, params: unknown[] = [], db: Db = pool()): Promise<T[]> {
  return (await db.query(sql, params)).rows as T[];
}

export async function one<T = Row>(sql: string, params: unknown[] = [], db: Db = pool()): Promise<T | null> {
  const rows = await q<T>(sql, params, db);
  return rows[0] ?? null;
}

/** INSERT / UPDATE / DELETE: returns affected rows and the new auto-increment id. */
export async function run(sql: string, params: unknown[] = [], db: Db = pool()) {
  const r = await db.query(sql, params);
  return { affectedRows: r.affectedRows, insertId: r.insertId };
}

/** INSERT and return the new row id. */
export async function insert(sql: string, params: unknown[] = [], db: Db = pool()): Promise<number> {
  return (await db.query(sql, params)).insertId;
}

/** Next value of a named counter (member codes, invoice numbers). */
export async function nextval(name: string, db: Db = pool()): Promise<number> {
  const r = await db.query("UPDATE counters SET value = LAST_INSERT_ID(value + 1) WHERE name = $1", [name]);
  if (!r.affectedRows) throw new Error(`Counter ${name} missing`);
  return r.insertId;
}

/** Run fn inside a transaction. Rolls back on error. */
export async function tx<T>(fn: (c: Tx) => Promise<T>): Promise<T> {
  const conn = await rawPool().getConnection();
  const c = new Tx(conn);
  try {
    await conn.beginTransaction();
    const out = await fn(c);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    await c.releaseLocks();
    conn.release();
  }
}

/** A user-facing error (message safe to show). */
export class UserError extends Error {}
export const fail = (msg: string): never => {
  throw new UserError(msg);
};
