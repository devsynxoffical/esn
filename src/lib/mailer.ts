import "server-only";

import { q } from "./db";

/**
 * Outgoing email. Set it up in Admin > Testing Tools > Email settings (saved in the database),
 * or with environment variables. Admin settings win over environment variables.
 *   1. Resend (recommended on Railway, which blocks SMTP on Hobby plans):
 *        RESEND_API_KEY=re_xxx   EMAIL_FROM="Elite Sale Network <no-reply@yourdomain.com>"
 *   2. SMTP (cPanel email, Gmail app password, any provider):
 *        SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER, SMTP_PASSWORD, EMAIL_FROM
 */

export type Mail = { to: string; subject: string; html: string; text: string };
export type MailerKind = "resend" | "smtp";
export type MailerConfig = { kind: MailerKind | null; from: string; resendKey: string; source: "admin" | "env" | null };

/** Sender used when nothing else is set: the domain verified in Resend. */
export const DEFAULT_FROM = "Elite Sale Network <no-reply@elitesalenetwork.com>";

/** Settings rows that hold email config. Kept out of Master Settings so the key is never shown or logged. */
export const EMAIL_KEYS = { resendKey: "email_resend_key", from: "email_from" } as const;

async function stored(): Promise<{ resendKey: string; from: string }> {
  try {
    const rows = await q<{ key: string; value: string }>(
      "SELECT `key`, value FROM settings WHERE `key` IN ($1, $2)",
      [EMAIL_KEYS.resendKey, EMAIL_KEYS.from],
    );
    const get = (k: string) => {
      const v = rows.find((r) => r.key === k)?.value;
      if (!v) return "";
      try {
        return String(JSON.parse(v) ?? "").trim();
      } catch {
        return v.trim();
      }
    };
    return { resendKey: get(EMAIL_KEYS.resendKey), from: get(EMAIL_KEYS.from) };
  } catch {
    return { resendKey: "", from: "" };
  }
}

export async function mailerConfig(): Promise<MailerConfig> {
  const db = await stored();
  const env = process.env;
  const resendKey = db.resendKey || (env.RESEND_API_KEY || "").trim();
  const smtp = !!(env.SMTP_HOST && env.SMTP_USER);
  const kind: MailerKind | null = resendKey ? "resend" : smtp ? "smtp" : null;
  const from = db.from || (env.EMAIL_FROM || "").trim() || (kind === "smtp" ? env.SMTP_USER! : DEFAULT_FROM);
  const source = db.resendKey ? "admin" : kind ? "env" : null;
  return { kind, from, resendKey, source };
}

export async function mailerKind(): Promise<MailerKind | null> {
  return (await mailerConfig()).kind;
}

export const mailerConfigured = async () => (await mailerKind()) !== null;

/** Masks an API key for display, e.g. re_AbCd••••••xyz */
export const maskKey = (k: string) => (k.length > 10 ? `${k.slice(0, 7)}••••••${k.slice(-3)}` : "••••••");

/** Turns Resend's JSON error into a short sentence an admin can act on. */
function resendError(status: number, body: string) {
  let msg = body;
  try {
    msg = JSON.parse(body).message || body;
  } catch {}
  if (/api key/i.test(msg)) return `Resend rejected the API key: ${msg}`;
  if (status === 401 || status === 403) {
    if (/domain/i.test(msg)) return `Resend refused the sender: ${msg} Use an address on your verified domain in "From".`;
    return `Resend rejected the API key (${status}): ${msg}`;
  }
  return `Resend error ${status}: ${msg}`.slice(0, 300);
}

/** Domain part of a From value like "Name <a@b.com>" or "a@b.com". */
export function fromDomain(from: string) {
  const m = from.match(/@([^\s>]+)\s*>?\s*$/);
  return m ? m[1].toLowerCase() : "";
}

/**
 * Checks a Resend key against Resend and confirms the sender's domain is verified there.
 * Returns an error sentence, or null when everything is fine.
 */
export async function checkResend(key: string, from: string): Promise<string | null> {
  let r: Response;
  try {
    r = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  } catch {
    return "Could not reach Resend to check the key. Check the server's internet access and try again.";
  }
  const body = await r.text();
  if (r.status === 401 && /restricted/i.test(body)) return null; // "sending access" key: valid, cannot list domains
  if (!r.ok) return resendError(r.status, body);
  let domains: { name: string; status: string; capabilities?: { sending?: string } }[] = [];
  try {
    domains = JSON.parse(body).data || [];
  } catch {}
  const want = fromDomain(from);
  const d = domains.find((x) => x.name.toLowerCase() === want);
  if (!d) {
    const names = domains.map((x) => x.name).join(", ") || "none";
    return `The sender domain "${want}" is not in this Resend account (domains there: ${names}). Change the From address.`;
  }
  if (d.status !== "verified") return `The domain ${d.name} is "${d.status}" in Resend. Finish the DNS records in Resend, then save again.`;
  if (d.capabilities?.sending === "disabled") return `Sending is disabled for ${d.name} in Resend.`;
  return null;
}

export async function sendMail(m: Mail, override?: Partial<MailerConfig>): Promise<void> {
  const cfg = { ...(await mailerConfig()), ...override };
  if (cfg.kind === "resend") {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: cfg.from, to: [m.to], subject: m.subject, html: m.html, text: m.text }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) throw new Error(resendError(r.status, (await r.text()).slice(0, 400)));
    return;
  }
  if (cfg.kind === "smtp") {
    const nodemailer = (await import("nodemailer")).default;
    const port = Number(process.env.SMTP_PORT || 465);
    const t = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
      connectionTimeout: 15_000,
    });
    await t.sendMail({ from: cfg.from, to: m.to, subject: m.subject, html: m.html, text: m.text });
    return;
  }
  throw new Error("Email is not set up. Add the Resend API key in Admin > Testing Tools.");
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Simple branded email with a big code box. */
export function codeEmail(opts: {
  site: string;
  name: string;
  code: string;
  minutes: number;
  purpose: string;
  baseUrl?: string;
}): Mail & { to: "" } {
  const { site, name, code, minutes, purpose, baseUrl } = opts;
  const header = baseUrl
    ? `<tr><td align="center" style="background:#0d1117;border-radius:16px 16px 0 0;padding:26px 28px 22px">
<img src="${esc(baseUrl)}/brand/email-logo.png" width="150" alt="${esc(site)}" style="display:block;width:150px;max-width:60%;height:auto;border:0"></td></tr>`
    : `<tr><td style="padding:28px 28px 8px"><div style="font-size:18px;font-weight:bold">${esc(site)}</div></td></tr>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f1f4f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0">
${header}
<tr><td style="padding:${baseUrl ? "26px" : "8px"} 28px 0;font-size:15px;line-height:1.6">Hi ${esc(name)},<br>${esc(purpose)}</td></tr>
<tr><td align="center" style="padding:22px 28px">
<div style="display:inline-block;font-size:34px;letter-spacing:10px;font-weight:bold;color:#c2410c;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:14px 22px">${esc(code)}</div>
</td></tr>
<tr><td style="padding:0 28px 26px;font-size:13px;line-height:1.6;color:#64748b">This code expires in ${minutes} minutes. If you did not ask for it, ignore this email. Never share this code with anyone.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `Hi ${name},\n${purpose}\n\nYour code: ${code}\n\nIt expires in ${minutes} minutes. If you did not ask for it, ignore this email.`;
  return { to: "", subject: `${code} is your ${site} registration code`, html, text };
}
