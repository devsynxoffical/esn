// Builds one showcase member with a real team (for tutorial videos). Not part of the app.
import { pool, tx, one, q, insert } from "../src/lib/db";
import { activate, nextMemberCode, closeDay, dayIn, addDays } from "../src/lib/engine";
import { hashPassword } from "../src/lib/password";
import { getSettings } from "../src/lib/settings";

const NAMES = ["Hamza Ali", "Sana Malik", "Bilal Ahmed", "Hira Khan", "Usman Raza", "Iqra Butt", "Faisal Qureshi", "Noor Fatima", "Talha Iqbal", "Amna Sheikh",
  "Kashif Mirza", "Rabia Aslam", "Saad Javed", "Mahnoor Akhtar", "Junaid Hussain", "Laiba Abbasi", "Zain Chaudhry", "Areeba Siddiqui", "Asad Malik", "Kiran Raza"];

async function main() {
  const pw = hashPassword("Demo@1234");
  const plan = await one("SELECT id FROM plans WHERE code = 'networker'");
  const prod = await one("SELECT id FROM products WHERE is_package ORDER BY sort LIMIT 1");
  const root = await one("SELECT id FROM users WHERE parent_id IS NULL AND role='member' ORDER BY id LIMIT 1");
  const s = await getSettings();
  const yesterday = addDays(dayIn(s.closing_timezone), -1);

  const make = async (name: string, sponsorId: number, leg: "L" | "R", phone: string, email: string | null) =>
    tx(async (c) => {
      const code = await nextMemberCode(c);
      const id = await insert(
        `INSERT INTO users (code, name, phone, email, cnic, city, address, password_hash, sponsor_id, preferred_leg, plan_id, product_id,
           payout_method, payout_title, payout_account, email_verified_at)
         VALUES ($1,$2,$3,$4,$5,'Lahore','House 12, Block C, Johar Town',$6,$7,$8,$9,$10,'JazzCash',$2,$3,now())`,
        [code, name, phone, email, `35202-${phone.slice(-7)}-${phone.slice(-1)}`, pw, sponsorId, leg, plan!.id, prod!.id],
        c,
      );
      await activate(c, { userId: id, method: "admin", actorId: 1 });
      return { id, code };
    });

  const star = await make("Ayesha Khan", root!.id, "L", "03215550101", "ayesha.khan@example.com");
  console.log("star", star.code);
  // her own directs on both legs, then a growing team (spillover) under them
  const team: number[] = [];
  for (let i = 0; i < 64; i++) {
    const own = i < 6;
    const sponsor = own ? star.id : team[Math.floor(Math.random() * team.length)];
    const leg: "L" | "R" = own ? (i % 2 ? "R" : "L") : Math.random() < 0.5 ? "L" : "R";
    const n = NAMES[i % NAMES.length];
    const u = await make(n, sponsor, leg, `0322${String(5550200 + i).padStart(7, "0")}`, null);
    team.push(u.id);
  }
  // move the team's pairs to yesterday and close it (pays up to the daily cap, flushes the rest)
  await q("UPDATE pairs SET day = $1 WHERE status = 'pending'", [yesterday]);
  await tx((c) => closeDay(c, yesterday, 1));
  const st = await one("SELECT code, total_pairs, earning_balance, total_earned, rank_level, left_count, right_count FROM users WHERE id = $1", [star.id]);
  console.log(st);
  await pool().end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
