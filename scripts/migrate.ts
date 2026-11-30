import { pool, q } from "../src/lib/db";
import { SCHEMA } from "../src/lib/schema";

async function main() {
  for (const sql of SCHEMA) await q(sql);
  console.log("Schema up to date.");
  await pool().end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
