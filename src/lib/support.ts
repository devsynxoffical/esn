/**
 * Support desk: paid password reset requests and member help tickets.
 *
 * Password reset flow:
 *   1. Member (not logged in) submits ID / mobile + payment details + screenshot -> status "pending".
 *      They get a ticket number and a private tracking code.
 *   2. Admin checks the payment -> "approved" (fee goes to the company ledger) or "rejected".
 *   3. Member opens the status page with number + code and sets a new password -> "completed".
 */
import { createHash, randomInt } from "node:crypto";
import { q, one, fail, insert, nextval, type Db, type Row, type Tx } from "./db";
import { getSettings } from "./settings";
import { companyLedger, audit } from "./engine";
import { hashPassword } from "./password";
import { normPhone } from "./validate";

export const CATEGORIES: Record<string, string> = {
  account: "Account & login",
  activation: "Activation & E-Pin",
  withdrawal: "Withdrawal & payments",
  commission: "Pairs & commission",
  order: "Order & delivery",
  other: "Other",
};

export const STATUS_LABEL: Record<string, string> = {
  pending: "Payment under review",
  approved: "Approved: set new password",
  completed: "Completed",
  rejected: "Rejected",
  open: "Open",
  answered: "Answered",
  closed: "Closed",
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newAccessCode(): string {
  let c = "";
  for (let i = 0; i < 8; i++) c += ALPHA[randomInt(ALPHA.length)];
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}
const codeHash = (code: string) => sha(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));

async function nextNumber(db: Db) {
  return `TKT-${String(await nextval("ticket", db)).padStart(6, "0")}`;
}

/** Ticket by number + tracking code (public status page), or null. */
export async function ticketByAccess(number: string, code: string): Promise<Row | null> {
  if (!number || !code) return null;
  const t = await one("SELECT * FROM support_tickets WHERE number = $1", [number.trim().toUpperCase()]);
  if (!t || !t.access_hash || t.access_hash !== codeHash(code)) return null;
  return t;
}

export async function messages(ticketId: number): Promise<Row[]> {
  return q(
    `SELECT m.*, u.name AS author FROM support_messages m LEFT JOIN users u ON u.id = m.user_id
     WHERE m.ticket_id = $1 ORDER BY m.id`,
    [ticketId],
  );
}

export async function addMessage(
  db: Db,
  ticketId: number,
  sender: "member" | "admin",
  userId: number | null,
  body: string,
  attachment: string | null,
) {
  if (!body.trim() && !attachment) fail("Write a message or attach a file.");
  if (body.length > 4000) fail("Message is too long (max 4000 characters).");
  await insert(
    `INSERT INTO support_messages (ticket_id, sender, user_id, body, attachment_url) VALUES ($1,$2,$3,$4,$5)`,
    [ticketId, sender, userId, body.trim(), attachment],
    db,
  );
  if (sender === "member") {
    await q(
      `UPDATE support_tickets SET needs_admin = TRUE, needs_member = FALSE, updated_at = now(),
         status = CASE WHEN status = 'answered' THEN 'open' ELSE status END
       WHERE id = $1`,
      [ticketId],
      db,
    );
  } else {
    await q(
      `UPDATE support_tickets SET needs_admin = FALSE, needs_member = TRUE, updated_at = now(),
         status = CASE WHEN status = 'open' THEN 'answered' ELSE status END
       WHERE id = $1`,
      [ticketId],
      db,
    );
  }
}

/** Public: create a paid password reset request. Returns number + tracking code. */
export async function createResetRequest(
  c: Tx,
  input: {
    member: string;
    name: string;
    phone: string;
    method: string;
    ref: string;
    proof: string;
    note: string;
    ip: string;
  },
) {
  const s = await getSettings(c);
  if (!s.password_reset_enabled) fail("Online password reset is turned off. Please contact the office.");
  const id = input.member.trim();
  const u = await one(
    `SELECT id, code, name, phone FROM users WHERE role = 'member' AND (upper(code) = upper($1) OR phone = $2) LIMIT 1`,
    [id, normPhone(id) || id],
    c,
  );
  if (!id) fail("Enter your Member ID or registered mobile number.");
  if (!u) fail("No member found with this ID or mobile number. Check and try again.");
  const open = await one(
    `SELECT number FROM support_tickets WHERE kind = 'password_reset' AND user_id = $1 AND status IN ('pending','approved') LIMIT 1`,
    [u!.id],
    c,
  );
  if (open) fail(`You already have a request (${open.number}) in progress. Check its status instead.`);
  const recent = await one<{ n: number }>(
    `SELECT count(*) AS n FROM support_tickets WHERE kind = 'password_reset'
       AND (user_id = $1 OR ip = $2) AND created_at > now() - INTERVAL 1 DAY`,
    [u!.id, input.ip],
    c,
  );
  if (Number(recent?.n) >= 5) fail("Too many requests today. Please contact the office.");

  const fee = Number(s.password_reset_fee) || 0;
  if (fee > 0 && (!input.ref || !input.proof)) fail("Enter the transaction ID and attach the payment screenshot.");
  const number = await nextNumber(c);
  const code = newAccessCode();
  const ticketId = await insert(
    `INSERT INTO support_tickets (number, kind, category, subject, status, user_id, member_code, contact_name, phone,
       fee, payment_method, payment_ref, payment_proof, access_hash, ip)
     VALUES ($1,'password_reset','account','Password reset request','pending',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [number, u!.id, u!.code, input.name, input.phone, fee, input.method || null, input.ref || null, input.proof || null, codeHash(code), input.ip],
    c,
  );
  await addMessage(
    c,
    ticketId,
    "member",
    null,
    [
      `Password reset requested for ${u!.code}.`,
      fee > 0 ? `Paid ${s.currency} ${fee} by ${input.method || "N/A"}, transaction ID ${input.ref || "N/A"}.` : "",
      input.note ? `Note: ${input.note}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    input.proof || null,
  );
  await audit(c, null, "support.reset_request", { number, code: u!.code });
  return { number, code };
}

/** Member (logged in): open a help ticket. */
export async function createTicket(
  c: Tx,
  user: Row,
  input: { category: string; subject: string; body: string; attachment: string | null },
) {
  const subject = input.subject.trim();
  if (subject.length < 4) fail("Write a short subject (what is the problem?).");
  if (input.body.trim().length < 5) fail("Describe the problem in a few words.");
  const busy = await one<{ n: number }>(
    `SELECT count(*) AS n FROM support_tickets WHERE user_id = $1 AND kind = 'general' AND status IN ('open','answered')`,
    [user.id],
    c,
  );
  if (Number(busy?.n) >= 5) fail("You already have 5 open tickets. Reply in an existing ticket instead.");
  const number = await nextNumber(c);
  const category = CATEGORIES[input.category] ? input.category : "other";
  const id = await insert(
    `INSERT INTO support_tickets (number, kind, category, subject, status, user_id, member_code, contact_name, phone)
     VALUES ($1,'general',$2,$3,'open',$4,$5,$6,$7)`,
    [number, category, subject.slice(0, 250), user.id, user.code, user.name, user.phone],
    c,
  );
  await addMessage(c, id, "member", user.id, input.body, input.attachment);
  return number;
}

/** Admin: payment verified. The member can now set a new password from the status page. */
export async function approveReset(c: Tx, ticketId: number, adminId: number, note: string) {
  const t = await one("SELECT * FROM support_tickets WHERE id = $1 FOR UPDATE", [ticketId], c);
  if (!t || t.kind !== "password_reset") fail("Request not found.");
  if (t!.status !== "pending") fail(`This request is already ${t!.status}.`);
  const s = await getSettings(c);
  const days = Math.max(1, Math.floor(Number(s.password_reset_valid_days) || 7));
  await q(
    `UPDATE support_tickets SET status = 'approved', reset_expires = now() + INTERVAL $2 DAY, handled_by = $3,
       admin_note = $4, needs_admin = FALSE, needs_member = TRUE, updated_at = now() WHERE id = $1`,
    [ticketId, days, adminId, note || null],
    c,
  );
  if (Number(t!.fee) > 0) await companyLedger(c, "reset_fee", Number(t!.fee), t!.user_id, `Password reset fee ${t!.number}`, ticketId);
  await addMessage(
    c,
    ticketId,
    "admin",
    adminId,
    `Payment verified. Open this request with your ticket number and tracking code and set your new password within ${days} day(s).` +
      (note ? `\n${note}` : ""),
    null,
  );
  await audit(c, adminId, "support.reset_approve", { number: t!.number });
}

export async function rejectReset(c: Tx, ticketId: number, adminId: number, reason: string) {
  if (reason.trim().length < 3) fail("Write the reason (the member will see it).");
  const t = await one("SELECT * FROM support_tickets WHERE id = $1 FOR UPDATE", [ticketId], c);
  if (!t || t.kind !== "password_reset") fail("Request not found.");
  if (!["pending", "approved"].includes(t!.status)) fail(`This request is already ${t!.status}.`);
  await q(
    `UPDATE support_tickets SET status = 'rejected', handled_by = $2, admin_note = $3, reset_expires = NULL,
       needs_admin = FALSE, needs_member = TRUE, updated_at = now() WHERE id = $1`,
    [ticketId, adminId, reason.trim()],
    c,
  );
  await addMessage(c, ticketId, "admin", adminId, `Request rejected: ${reason.trim()}`, null);
  await audit(c, adminId, "support.reset_reject", { number: t!.number });
}

/** Member sets the new password after approval (from the public status page). */
export async function completeReset(c: Tx, ticket: Row, password: string, confirm: string) {
  if (ticket.kind !== "password_reset") fail("This is not a password reset request.");
  if (ticket.status !== "approved") fail("This request is not approved yet.");
  if (!ticket.reset_expires || new Date(ticket.reset_expires).getTime() < Date.now())
    fail("The time to set a new password has passed. Please contact the office.");
  if (password.length < 8) fail("Password must be at least 8 characters.");
  if (password !== confirm) fail("The two passwords do not match.");
  await q("UPDATE users SET password_hash = $2 WHERE id = $1", [ticket.user_id, hashPassword(password)], c);
  await q("DELETE FROM sessions WHERE user_id = $1", [ticket.user_id], c);
  await q(
    `UPDATE support_tickets SET status = 'completed', reset_used_at = now(), needs_member = FALSE, updated_at = now() WHERE id = $1`,
    [ticket.id],
    c,
  );
  await addMessage(c, ticket.id, "member", null, "New password set.", null);
  await q("UPDATE support_tickets SET needs_admin = FALSE WHERE id = $1", [ticket.id], c);
  await audit(c, ticket.user_id, "support.reset_complete", { number: ticket.number });
}

/** True when this user may download the private file (admin, or the member who owns the ticket). */
export async function canSeeFile(user: Row | null, url: string): Promise<boolean> {
  if (!user) return false;
  if (user.role === "admin") return true;
  const r = await one(
    `SELECT 1 AS ok FROM support_tickets t WHERE t.user_id = $1 AND (t.payment_proof = $2 OR EXISTS (
       SELECT 1 FROM support_messages m WHERE m.ticket_id = t.id AND m.attachment_url = $2)) LIMIT 1`,
    [user.id, url],
  );
  if (r) return true;
  const p = await one("SELECT 1 AS ok FROM epin_requests WHERE user_id = $1 AND payment_proof = $2 LIMIT 1", [user.id, url]);
  return !!p;
}

/** True when an approved reset was not used in time. */
export function resetExpired(t: Row): boolean {
  return t.status === "approved" && !!t.reset_expires && new Date(t.reset_expires).getTime() < Date.now();
}
