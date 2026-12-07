import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { one, q, fail, tx, pool, insert, type Row } from "./db";
import { getSettings } from "./settings";
import { hashPassword } from "./password";
import { nextMemberCode, getRoot, audit } from "./engine";
import { normPhone, normCnic, isPhone } from "./validate";
import { mailerConfigured, codeEmail } from "./mailer";
import { siteUrl } from "./site-url";
import { notify, sendLogged } from "./notify";

/**
 * Sign-up flow:
 *   1. validateSignup() checks the form.
 *   2a. Email verification on  -> startVerification() saves a pending sign-up and emails a 6-digit code.
 *       verifySignup() checks the code and only then createMember() makes the account.
 *   2b. Email verification off -> createMember() straight away.
 */

export const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const MAX_SENDS = 5;
const RESEND_SECONDS = 60;

export type Signup = {
  name: string;
  phone: string;
  email: string | null;
  cnic: string | null;
  city: string | null;
  address: string | null;
  passwordHash: string;
  sponsorId: number | null;
  leg: "L" | "R";
  planId: number;
  productId: number;
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 191;

export async function verificationOn(): Promise<boolean> {
  const s = await getSettings();
  return !!s.email_verification && (await mailerConfigured());
}

export function maskEmail(e: string) {
  const [u, d] = e.split("@");
  return `${u.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
}

/** Checks the sign-up form. Throws a user-facing error when something is wrong. */
export async function validateSignup(fd: FormData, needEmail: boolean): Promise<Signup> {
  const s = await getSettings();
  const str = (k: string) => String(fd.get(k) ?? "").trim();
  if (!s.allow_registration) fail("Registration is closed. Please contact the office.");
  const name = str("name");
  const phone = normPhone(str("phone"));
  const email = str("email").toLowerCase();
  const cnicRaw = str("cnic");
  const cnic = cnicRaw ? normCnic(cnicRaw) : "";
  const password = String(fd.get("password") ?? "");
  const confirm = String(fd.get("confirm") ?? "");

  if (name.length < 3) fail("Enter your full name.");
  if (!isPhone(phone)) fail("Enter a valid mobile number like 03001234567.");
  if (needEmail && !email) fail("Enter your email address. We send your registration code there.");
  if (email && !isEmail(email)) fail("Enter a valid email address.");
  if (s.require_cnic && !cnic) fail("Enter a valid 13-digit CNIC.");
  if (cnicRaw && !cnic) fail("CNIC must be 13 digits.");
  if (password.length < 8) fail("Password must be at least 8 characters.");
  if (password !== confirm) fail("Passwords do not match.");
  await checkUnique({ phone, email: email || null, cnic: cnic || null });

  let ref = str("ref").toUpperCase();
  if (!ref) ref = String(s.default_sponsor_code || "").toUpperCase();
  let sponsorId: number | null = null;
  if (ref) {
    const sp = await one("SELECT id FROM users WHERE upper(code) = $1 AND role = 'member' AND status <> 'blocked'", [ref]);
    if (!sp) fail("Sponsor ID not found. Check your referral link.");
    sponsorId = sp!.id;
  } else if (s.require_sponsor) {
    fail("A sponsor ID is required to register.");
  } else {
    sponsorId = (await getRoot(pool()))?.id ?? null;
  }
  const plan = await one("SELECT id FROM plans WHERE id = $1 AND active AND public", [Number(fd.get("plan_id"))]);
  if (!plan) fail("Choose a plan.");
  const product = await one("SELECT id FROM products WHERE id = $1 AND is_package AND active", [Number(fd.get("product_id"))]);
  if (!product) fail("Choose your product (Handsfree or Watch).");

  return {
    name,
    phone,
    email: email || null,
    cnic: cnic || null,
    city: str("city") || null,
    address: str("address") || null,
    passwordHash: hashPassword(password),
    sponsorId,
    leg: str("leg") === "R" ? "R" : "L",
    planId: plan!.id,
    productId: product!.id,
  };
}

async function checkUnique(d: { phone: string; email: string | null; cnic: string | null }) {
  const s = await getSettings();
  if (s.unique_phone && (await one("SELECT 1 AS ok FROM users WHERE phone = $1", [d.phone])))
    fail("This mobile number is already registered.");
  if (s.unique_email && d.email && (await one("SELECT 1 AS ok FROM users WHERE lower(email) = $1", [d.email])))
    fail("This email is already registered. Log in or use another email.");
  if (s.unique_cnic && d.cnic && (await one("SELECT 1 AS ok FROM users WHERE cnic = $1", [d.cnic])))
    fail("This CNIC is already registered. One CNIC = one account.");
}

/** Creates the member account (inactive until the E-Pin). */
export async function createMember(d: Signup, emailVerified: boolean): Promise<{ id: number; code: string }> {
  const u = await tx(async (c) => {
    const code = await nextMemberCode(c);
    const id = await insert(
      `INSERT INTO users (code, name, phone, email, cnic, city, address, password_hash, sponsor_id, preferred_leg, plan_id, product_id,
         email_verified_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        code, d.name, d.phone, d.email, d.cnic, d.city, d.address, d.passwordHash, d.sponsorId, d.leg, d.planId, d.productId,
        emailVerified ? new Date() : null,
      ],
      c,
    );
    await audit(c, id, "member.register", { code, sponsorId: d.sponsorId, leg: d.leg, emailVerified });
    return { id, code };
  });
  await welcome(u.id, d.planId);
  return u;
}

/** Welcome email with the new ID and the package price to pay. */
export async function welcome(userId: number, planId: number | null) {
  const p = planId ? await one("SELECT name, price FROM plans WHERE id = $1", [planId]) : null;
  await notify("welcome", userId, { plan: p?.name ?? "", price: p ? Number(p.price) : null });
}

async function emailCode(email: string, name: string, code: string) {
  const s = await getSettings();
  const m = codeEmail({
    site: s.site_name,
    name: name.split(" ")[0] || name,
    code,
    minutes: CODE_MINUTES,
    purpose: "Use this code to finish creating your account:",
    baseUrl: await siteUrl(),
  });
  try {
    await sendLogged("signup_code", email, m);
  } catch (e) {
    console.error("email send failed", e);
    fail("We could not send the email right now. Check the address or try again in a minute.");
  }
}

const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Saves the sign-up and emails a code. Returns the token for the verify page. */
export async function startVerification(d: Signup, ip: string): Promise<string> {
  const email = d.email!;
  await q("DELETE FROM registration_pending WHERE created_at < now() - INTERVAL 1 DAY");
  const recent = await one<{ n: number }>(
    "SELECT count(*) AS n FROM registration_pending WHERE (email = $1 OR ip = $2) AND created_at > now() - INTERVAL 1 HOUR",
    [email, ip],
  );
  if (Number(recent?.n) >= 6) fail("Too many sign-up attempts. Please wait an hour and try again.");
  // one pending sign-up per email or mobile: the newest wins
  await q("DELETE FROM registration_pending WHERE email = $1 OR phone = $2", [email, d.phone]);
  const token = randomBytes(24).toString("base64url");
  const code = newCode();
  await emailCode(email, d.name, code);
  await insert(
    `INSERT INTO registration_pending (token_hash, email, phone, payload, code_hash, expires_at, ip)
     VALUES ($1,$2,$3,$4,$5, now() + INTERVAL ${CODE_MINUTES} MINUTE, $6)`,
    [sha(token), email, d.phone, JSON.stringify(d), sha(`${token}:${code}`), ip],
  );
  return token;
}

export async function pendingByToken(token: string): Promise<Row | null> {
  if (!token || token.length > 100) return null;
  return one("SELECT * FROM registration_pending WHERE token_hash = $1", [sha(token)]);
}

export function secondsUntilResend(p: Row): number {
  const since = (Date.now() - new Date(p.last_sent_at).getTime()) / 1000;
  return Math.max(0, Math.ceil(RESEND_SECONDS - since));
}

export async function resendCode(token: string) {
  const p = await pendingByToken(token);
  if (!p) fail("This sign-up has expired. Please register again.");
  if (p!.sends >= MAX_SENDS) fail("Too many codes sent. Please register again later or contact the office.");
  const wait = secondsUntilResend(p!);
  if (wait > 0) fail(`Please wait ${wait} seconds before asking for a new code.`);
  const d = JSON.parse(p!.payload) as Signup;
  const code = newCode();
  await emailCode(p!.email, d.name, code);
  await q(
    `UPDATE registration_pending SET code_hash = $2, attempts = 0, sends = sends + 1, last_sent_at = now(),
       expires_at = now() + INTERVAL ${CODE_MINUTES} MINUTE WHERE id = $1`,
    [p!.id, sha(`${token}:${code}`)],
  );
}

/** Checks the code. On success creates the account and removes the pending sign-up. */
export async function verifySignup(token: string, code: string): Promise<{ id: number; code: string }> {
  const p = await pendingByToken(token);
  if (!p) fail("This sign-up has expired. Please register again.");
  if (new Date(p!.expires_at).getTime() < Date.now()) fail("This code has expired. Tap “Send a new code”.");
  if (p!.attempts >= MAX_ATTEMPTS) fail("Too many wrong codes. Tap “Send a new code”.");
  const clean = code.replace(/\D/g, "");
  if (clean.length !== 6 || sha(`${token}:${clean}`) !== p!.code_hash) {
    await q("UPDATE registration_pending SET attempts = attempts + 1 WHERE id = $1", [p!.id]);
    const left = MAX_ATTEMPTS - p!.attempts - 1;
    fail(left > 0 ? `Wrong code. ${left} attempt(s) left.` : "Too many wrong codes. Tap “Send a new code”.");
  }
  // claim the pending row first so a double click cannot create two accounts
  const del = await pool().query("DELETE FROM registration_pending WHERE id = $1", [p!.id]);
  if (!del.affectedRows) fail("This sign-up was already completed. Please log in.");
  const d = JSON.parse(p!.payload) as Signup;
  await checkUnique({ phone: d.phone, email: d.email, cnic: d.cnic });
  return createMember(d, true);
}
