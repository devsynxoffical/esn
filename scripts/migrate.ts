import { pool, q } from "../src/lib/db";
import { SCHEMA, ADDED_COLUMNS } from "../src/lib/schema";

async function main() {
  for (const sql of SCHEMA) await q(sql);
  for (const [table, col, def] of ADDED_COLUMNS) {
    const has = await q(
      "SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = $1 AND column_name = $2",
      [table, col],
    );
    if (!has.length) await q(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${def}`);
  }
  console.log("Schema up to date.");
  await pool().end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
