import "server-only";
import { q, one, insert, nextval, fail, type Tx, type Row } from "./db";
import { audit } from "./engine";
import { generatePins } from "./ops";

/**
 * Online E-Pin purchase: an inactive member pays by bank / wallet transfer, uploads the screenshot and transaction ID,
 * the admin checks it and approves. Only then is the 16-digit E-Pin created (owned by the member) and emailed.
 */

export async function createEpinRequest(
  c: Tx,
  userId: number,
  input: { method: string; ref: string; proof: string | null; note: string },
): Promise<Row> {
  const u = await one("SELECT id, code, status, plan_id FROM users WHERE id = $1 FOR UPDATE", [userId], c);
  if (!u) fail("Member not found.");
  if (u!.status === "active") fail("Your ID is already active.");
  if (u!.status === "blocked") fail("Your account is blocked. Contact support.");
  const pending = await one("SELECT number FROM epin_requests WHERE user_id = $1 AND status = 'pending'", [userId], c);
  if (pending) fail(`Your payment ${pending.number} is already being checked. Please wait for approval.`);
  const method = await one("SELECT name FROM payment_methods WHERE active AND name = $1", [input.method], c);
  if (!method) fail("Choose how you paid.");
  const ref = input.ref.replace(/\s+/g, "").toUpperCase();
  if (ref.length < 4 || ref.length > 100) fail("Enter the transaction ID (TID) from your payment receipt.");
  if (!input.proof) fail("Upload the payment screenshot.");
  const used = await one("SELECT number FROM epin_requests WHERE payment_ref = $1 AND status <> 'rejected' LIMIT 1", [ref], c);
  if (used) fail("This transaction ID was already submitted. Each payment can be used only once.");
  let plan = u!.plan_id ? await one("SELECT id, name, price FROM plans WHERE id = $1 AND active", [u!.plan_id], c) : null;
  if (!plan) plan = await one("SELECT id, name, price FROM plans WHERE active ORDER BY sort, id LIMIT 1", [], c);
  if (!plan) fail("No package is available right now. Contact support.");
  const number = `PAY-${String(await nextval("payreq", c)).padStart(6, "0")}`;
  const id = await insert(
    `INSERT INTO epin_requests (number, user_id, plan_id, amount, payment_method, payment_ref, payment_proof, note)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [number, userId, plan!.id, plan!.price, method!.name, ref, input.proof, input.note.slice(0, 500) || null],
    c,
  );
  await audit(c, userId, "epin_request.create", { number, amount: plan!.price, method: method!.name });
  return { id, number, amount: Number(plan!.price), plan: plan!.name, method: method!.name, ref };
}

async function lockPending(c: Tx, id: number) {
  const r = await one("SELECT * FROM epin_requests WHERE id = $1 FOR UPDATE", [id], c);
  if (!r) fail("Payment request not found.");
  if (r!.status !== "pending") fail(`Already ${r!.status}.`);
  return r!;
}

/** Approve: create one E-Pin for the member's plan, owned by the member. Returns the code (for the email). */
export async function approveEpinRequest(c: Tx, id: number, adminId: number, note: string) {
  const r = await lockPending(c, id);
  const { codes } = await generatePins(c, { planId: r.plan_id, count: 1, ownerId: r.user_id, actorId: adminId });
  const pin = await one("SELECT id FROM epins WHERE code = $1", [codes[0]], c);
  await q(
    `UPDATE epin_requests SET status = 'approved', epin_id = $2, admin_note = $3, handled_by = $4, handled_at = now() WHERE id = $1`,
    [id, pin!.id, note.slice(0, 500) || null, adminId],
    c,
  );
  const plan = await one("SELECT name FROM plans WHERE id = $1", [r.plan_id], c);
  await audit(c, adminId, "epin_request.approve", { number: r.number, amount: r.amount });
  return { userId: r.user_id as number, number: r.number as string, pin: codes[0], plan: plan?.name ?? "", amount: Number(r.amount) };
}

export async function rejectEpinRequest(c: Tx, id: number, adminId: number, reason: string) {
  if (reason.trim().length < 3) fail("Write the reason, so the member knows what to fix.");
  const r = await lockPending(c, id);
  await q(
    `UPDATE epin_requests SET status = 'rejected', admin_note = $2, handled_by = $3, handled_at = now() WHERE id = $1`,
    [id, reason.trim().slice(0, 500), adminId],
    c,
  );
  await audit(c, adminId, "epin_request.reject", { number: r.number, reason });
  return { userId: r.user_id as number, number: r.number as string, ref: r.payment_ref as string };
}
