import "server-only";
import { one, tx } from "./db";
import { getSettings } from "./settings";
import { notifyNewRanks } from "./notify";
import { runDueClosings, dayIn, addDays } from "./engine";

let lastCheck = 0;

/**
 * Backup for the midnight cron: when anyone opens the dashboard/admin after midnight,
 * any unclosed past day is closed automatically. Checks at most once a minute per server.
 */
export async function maybeRunClosings() {
  if (Date.now() - lastCheck < 60_000) return;
  lastCheck = Date.now();
  try {
    const s = await getSettings();
    const today = dayIn(s.closing_timezone);
    const due = await one(
      `SELECT (EXISTS (SELECT 1 FROM pairs WHERE status = 'pending' AND day < $1)
           OR NOT EXISTS (SELECT 1 FROM closings WHERE day = $2)) AS due`,
      [today, addDays(today, -1)],
    );
    if (due && Number(due.due)) {
      await runDueClosings(tx);
      await notifyNewRanks();
    }
  } catch (e) {
    console.error("auto-closing failed", e);
  }
}
