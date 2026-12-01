import "server-only";

/**
 * Outgoing email. Two ways to send, set in the environment variables:
 *   1. Resend (recommended on Railway, which blocks SMTP on Hobby plans):
 *        RESEND_API_KEY=re_xxx   EMAIL_FROM="Elite Sales Network <no-reply@yourdomain.com>"
 *   2. SMTP (cPanel email, Gmail app password, any provider):
 *        SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER, SMTP_PASSWORD, EMAIL_FROM
 */

export type Mail = { to: string; subject: string; html: string; text: string };

export function mailerKind(): "resend" | "smtp" | null {
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.SMTP_HOST && process.env.SMTP_USER) return "smtp";
  return null;
}

export const mailerConfigured = () => mailerKind() !== null;

function from() {
  return process.env.EMAIL_FROM || process.env.SMTP_USER || "Elite Sales Network <onboarding@resend.dev>";
}

export async function sendMail(m: Mail): Promise<void> {
  const kind = mailerKind();
  if (kind === "resend") {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: from(), to: [m.to], subject: m.subject, html: m.html, text: m.text }),
    });
    if (!r.ok) throw new Error(`Resend error ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return;
  }
  if (kind === "smtp") {
    const nodemailer = (await import("nodemailer")).default;
    const port = Number(process.env.SMTP_PORT || 465);
    const t = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
      connectionTimeout: 15_000,
    });
    await t.sendMail({ from: from(), to: m.to, subject: m.subject, html: m.html, text: m.text });
    return;
  }
  throw new Error("Email is not set up. Add RESEND_API_KEY or SMTP settings.");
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
