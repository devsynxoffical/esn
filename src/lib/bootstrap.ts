import { one, q, tx } from "./db";
import { SCHEMA, ADDED_COLUMNS } from "./schema";
import { seedDefaults } from "./seed";
import { normPhone } from "./validate";

const g = globalThis as unknown as { __esnReady?: Promise<void> };

/**
 * Makes sure the database is ready. On the very first run against an empty database it creates
 * all tables and the default plans, ranks, products, the admin login (from ADMIN_PHONE /
 * ADMIN_PASSWORD) and the company top ID. On later runs it only applies new schema changes.
 * Runs once per server instance; safe when several instances start at the same time.
 */
export function ensureReady(): Promise<void> {
  if (!g.__esnReady) {
    g.__esnReady = setup().catch((e) => {
      g.__esnReady = undefined;
      throw e;
    });
  }
  return g.__esnReady;
}

async function setup() {
  // Check the server version first: the app needs MySQL 8+ or MariaDB 10.3+.
  const v = String((await one<{ v: string }>("SELECT VERSION() AS v"))?.v ?? "");
  const maria = /mariadb/i.test(v);
  const [maj, min] = v.split(".").map((x) => parseInt(x, 10));
  if ((maria && (maj < 10 || (maj === 10 && min < 3))) || (!maria && maj < 8)) {
    throw new Error(`Database version ${v} is too old. Use MySQL 8 or newer, or MariaDB 10.3 or newer.`);
  }
  // Tables (CREATE TABLE IF NOT EXISTS, so this is safe on every start)
  for (const sql of SCHEMA) await q(sql);
  for (const [table, col, def] of ADDED_COLUMNS) {
    const has = await one(
      "SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = $1 AND column_name = $2",
      [table, col],
    );
    if (!has) await q(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${def}`);
  }
  await tx(async (c) => {
    await c.lock("setup");
    const admin = await one("SELECT id FROM users WHERE role = 'admin' LIMIT 1", [], c);
    if (admin) return;
    const adminPhone = process.env.ADMIN_PHONE ? normPhone(process.env.ADMIN_PHONE) : "";
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPhone || !adminPassword || adminPassword.length < 8) {
      throw new Error(
        "First-time setup: set ADMIN_PHONE and ADMIN_PASSWORD (8+ characters) in the .env file / environment variables, then restart the app.",
      );
    }
    await seedDefaults(c, { adminPhone, adminPassword, withCompanyRoot: true });
  });
}

/** Returns a human-readable setup problem, or null when the database is ready. */
export async function setupProblem(): Promise<string | null> {
  try {
    await ensureReady();
    return null;
  } catch (e) {
    console.error("ESN setup failed:", e);
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.startsWith("DB_NAME") || msg.startsWith("Database version") || msg.startsWith("First-time setup")) return msg;
    return "Could not connect to the database. Check DB_HOST, DB_NAME, DB_USER and DB_PASSWORD in the .env file, and that the user is added to the database with all privileges.";
  }
}
