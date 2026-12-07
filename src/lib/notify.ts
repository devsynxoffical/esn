import "server-only";
import { after } from "next/server";
import { q, one, run, type Row } from "./db";
import { getSettings, type Settings } from "./settings";
import { mailerConfigured, sendMail, type Mail } from "./mailer";
import { siteUrl } from "./site-url";
import { money } from "./fmt";

/**
 * Member emails. Every event (welcome, payment approved with the E-Pin, withdrawal paid, ...) goes through notify():
 * it checks the admin switch for that kind of email, skips members without an email address, sends after the
 * response so pages stay fast, never throws, and writes every attempt to email_log.
 */

type Toggle =
  | "email_welcome"
  | "email_payment"
  | "email_activation"
  | "email_withdrawal"
  | "email_password_reset"
  | "email_support_reply"
  | "email_order"
  | "email_rank";

export type Kind =
  | "welcome"
  | "payment_received"
  | "payment_approved"
  | "payment_rejected"
  | "activated"
  | "withdrawal_requested"
  | "withdrawal_paid"
  | "withdrawal_rejected"
  | "reset_received"
  | "reset_approved"
  | "reset_rejected"
  | "support_reply"
  | "order_dispatched"
  | "order_delivered"
  | "rank_achieved";

const TOGGLE: Record<Kind, Toggle> = {
  welcome: "email_welcome",
  payment_received: "email_payment",
  payment_approved: "email_payment",
  payment_rejected: "email_payment",
  activated: "email_activation",
  withdrawal_requested: "email_withdrawal",
  withdrawal_paid: "email_withdrawal",
  withdrawal_rejected: "email_withdrawal",
  reset_received: "email_password_reset",
  reset_approved: "email_password_reset",
  reset_rejected: "email_password_reset",
  support_reply: "email_support_reply",
  order_dispatched: "email_order",
  order_delivered: "email_order",
  rank_achieved: "email_rank",
};

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

type Block = {
  title: string;
  intro: string;
  rows?: [string, string][];
  highlight?: { label: string; value: string };
  cta?: { label: string; href: string };
  outro?: string;
};

/** Branded email layout shared by every notification (same look as the sign-up code email). */
export function render(s: Settings, base: string, name: string, b: Block): { html: string; text: string } {
  const site = s.site_name;
  const header = base
    ? `<tr><td align="center" style="background:#0d1117;border-radius:16px 16px 0 0;padding:26px 28px 22px">
<img src="${esc(base)}/brand/email-logo.png" width="150" alt="${esc(site)}" style="display:block;width:150px;max-width:60%;height:auto;border:0"></td></tr>`
    : `<tr><td style="padding:28px 28px 8px"><div style="font-size:18px;font-weight:bold">${esc(site)}</div></td></tr>`;
  const rows = (b.rows || [])
    .filter(([, v]) => v !== "" && v != null)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:7px 0;color:#64748b;font-size:13px;border-bottom:1px solid #f1f5f9">${esc(k)}</td>
<td align="right" style="padding:7px 0;font-size:13px;font-weight:bold;color:#0f172a;border-bottom:1px solid #f1f5f9">${esc(v)}</td></tr>`,
    )
    .join("");
  const hl = b.highlight
    ? `<tr><td align="center" style="padding:6px 28px 18px"><div style="font-size:12px;color:#64748b;margin-bottom:6px">${esc(b.highlight.label)}</div>
<div style="display:inline-block;font-family:'Courier New',monospace;font-size:24px;letter-spacing:3px;font-weight:bold;color:#c2410c;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:12px 18px">${esc(b.highlight.value)}</div></td></tr>`
    : "";
  const cta =
    b.cta && base
      ? `<tr><td align="center" style="padding:4px 28px 22px"><a href="${esc(base + b.cta.href)}" style="display:inline-block;background:#ea580c;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 22px;border-radius:10px">${esc(b.cta.label)}</a></td></tr>`
      : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f1f4f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0">
${header}
<tr><td style="padding:24px 28px 4px;font-size:19px;font-weight:bold">${esc(b.title)}</td></tr>
<tr><td style="padding:6px 28px 14px;font-size:15px;line-height:1.6">Hi ${esc(name)},<br>${esc(b.intro)}</td></tr>
${hl}
${rows ? `<tr><td style="padding:0 28px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>` : ""}
${cta}
${b.outro ? `<tr><td style="padding:0 28px 14px;font-size:14px;line-height:1.6;color:#334155">${esc(b.outro)}</td></tr>` : ""}
<tr><td style="padding:10px 28px 24px;font-size:12px;line-height:1.6;color:#94a3b8;border-top:1px solid #f1f5f9">
${esc(site)}${s.support_phone ? ` · ${esc(s.support_phone)}` : ""}${s.support_whatsapp ? ` · WhatsApp ${esc(s.support_whatsapp)}` : ""}<br>
This is an automatic message about your account.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    `Hi ${name},`,
    b.intro,
    b.highlight ? `\n${b.highlight.label}: ${b.highlight.value}` : "",
    ...(b.rows || []).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    b.cta && base ? `\n${b.cta.label}: ${base}${b.cta.href}` : "",
    b.outro || "",
    `\n${site}`,
  ]
    .filter(Boolean)
    .join("\n");
  return { html, text };
}

/** Subject + content for each kind. `d` holds the event details. */
function build(kind: Kind, s: Settings, d: Row): { subject: string } & Block {
  const m = (n: unknown) => money(Number(n || 0), s.currency);
  switch (kind) {
    case "welcome":
      return {
        subject: `Welcome to ${s.site_name}: your ID is ${d.code}`,
        title: "Your account is ready",
        intro: `Welcome to ${s.site_name}! Your account has been created. Log in with your Member ID or mobile number.`,
        rows: [
          ["Member ID", d.code],
          ["Plan", d.plan],
          ["Package price", d.price != null ? m(d.price) : ""],
        ],
        cta: { label: "Activate my ID", href: "/dashboard/activate" },
        outro:
          "Next step: pay for your package online (QR code or account number on the Activate page), upload the payment screenshot, and you will receive your 16-digit E-Pin by email once it is approved.",
      };
    case "payment_received":
      return {
        subject: `Payment received (${d.number}): under review`,
        title: "We received your payment proof",
        intro: "Thank you! Our team is checking your payment. You will get your E-Pin by email as soon as it is approved.",
        rows: [
          ["Request", d.number],
          ["Amount", m(d.amount)],
          ["Paid by", d.method],
          ["Transaction ID", d.ref],
        ],
        outro: s.support_hours ? `Payments are checked ${s.support_hours}.` : "",
      };
    case "payment_approved":
      return {
        subject: `Your E-Pin is ready (${d.number})`,
        title: "Payment approved: here is your E-Pin",
        intro: "Your payment has been approved. Use this 16-digit E-Pin to activate your ID.",
        highlight: { label: "Your E-Pin", value: d.pin },
        rows: [
          ["Request", d.number],
          ["Plan", d.plan],
          ["Amount", m(d.amount)],
        ],
        cta: { label: "Activate now", href: "/dashboard/activate" },
        outro: "Keep this E-Pin private. It can be used only once.",
      };
    case "payment_rejected":
      return {
        subject: `Payment not approved (${d.number})`,
        title: "We could not approve your payment",
        intro: "Your payment proof was checked but could not be approved.",
        rows: [
          ["Request", d.number],
          ["Reason", d.reason],
          ["Transaction ID", d.ref],
        ],
        cta: { label: "Send it again", href: "/dashboard/activate" },
        outro: "If you think this is a mistake, open a support ticket from your dashboard.",
      };
    case "activated":
      return {
        subject: `Your ID ${d.code} is active`,
        title: "Your ID is active",
        intro: "Congratulations! Your business ID is now active. Your product order has been placed and your invoice is ready.",
        rows: [
          ["Member ID", d.code],
          ["Plan", d.plan],
          ["Invoice", d.invoice],
        ],
        cta: { label: "Open my dashboard", href: "/dashboard" },
        outro: "Share your Left and Right referral links from the dashboard to start building your team.",
      };
    case "withdrawal_requested":
      return {
        subject: `Withdrawal request #${d.id} received`,
        title: "Withdrawal request received",
        intro: "We received your withdrawal request. You will get another email when it is paid.",
        rows: [
          ["Request", `#${d.id}`],
          ["Amount", m(d.amount)],
          ["Service fee", m(d.fee)],
          ["You receive", m(d.net)],
          ["To", `${d.method} · ${d.account}`],
        ],
      };
    case "withdrawal_paid":
      return {
        subject: `Withdrawal #${d.id} paid: ${m(d.net)}`,
        title: "Your withdrawal has been paid",
        intro: `We sent ${m(d.net)} to your ${d.method} account.`,
        rows: [
          ["Request", `#${d.id}`],
          ["Paid", m(d.net)],
          ["To", `${d.method} · ${d.account}`],
          ["Transaction / note", d.note],
        ],
        cta: { label: "View my wallet", href: "/dashboard/wallet" },
      };
    case "withdrawal_rejected":
      return {
        subject: `Withdrawal #${d.id} was not approved`,
        title: "Withdrawal not approved",
        intro: `Your withdrawal request was not approved. The full amount (${m(d.amount)}) is back in your Earning wallet.`,
        rows: [
          ["Request", `#${d.id}`],
          ["Reason", d.note],
        ],
        cta: { label: "View my wallet", href: "/dashboard/wallet" },
      };
    case "reset_received":
      return {
        subject: `Password reset request ${d.number} received`,
        title: "Password reset request received",
        intro: "We received your password reset request. Our team is checking your payment.",
        rows: [
          ["Ticket", d.number],
          ["Member ID", d.code],
        ],
        outro: "Keep the tracking code shown on the website after you sent the request. You need it to set your new password.",
      };
    case "reset_approved":
      return {
        subject: `Password reset approved (${d.number})`,
        title: "Set your new password",
        intro: "Your password reset is approved. Open the status page with your ticket number and tracking code and set a new password.",
        rows: [
          ["Ticket", d.number],
          ["Set it before", d.until],
        ],
        cta: { label: "Set new password", href: `/support/status?t=${encodeURIComponent(d.number)}` },
      };
    case "reset_rejected":
      return {
        subject: `Password reset ${d.number} not approved`,
        title: "Password reset not approved",
        intro: "Your password reset request could not be approved.",
        rows: [
          ["Ticket", d.number],
          ["Reason", d.reason],
        ],
      };
    case "support_reply":
      return {
        subject: `Reply to your ticket ${d.number}`,
        title: "The office replied to your ticket",
        intro: `New reply on "${d.subject}":`,
        outro: String(d.body || "").slice(0, 1500),
        cta: { label: "Open the ticket", href: d.href || `/dashboard/support/${encodeURIComponent(d.number)}` },
      };
    case "order_dispatched":
      return {
        subject: `Your order #${d.id} is on the way`,
        title: "Your order has been dispatched",
        intro: `Good news! Your ${d.product} is on its way.`,
        rows: [
          ["Order", `#${d.id}`],
          ["Courier", d.courier],
          ["Tracking ID", d.tracking],
        ],
        cta: { label: "My orders", href: "/dashboard/orders" },
      };
    case "order_delivered":
      return {
        subject: `Order #${d.id} delivered`,
        title: "Your order was delivered",
        intro: `Your ${d.product} has been delivered. Enjoy it!`,
        rows: [["Order", `#${d.id}`]],
      };
    case "rank_achieved":
      return {
        subject: `Congratulations! You reached ${d.rank}`,
        title: `New rank: ${d.rank}`,
        intro: "Well done! You reached a new rank. Choose your reward (gift or cash) from your dashboard.",
        rows: [
          ["Rank", d.rank],
          ["Gift", d.gift],
          ["Or cash", d.cash ? m(d.cash) : ""],
        ],
        cta: { label: "Choose my reward", href: "/dashboard/ranks" },
      };
  }
}

async function log(userId: number | null, to: string, kind: string, subject: string, status: string, error?: string) {
  try {
    await q(
      `INSERT INTO email_log (user_id, to_email, kind, subject, status, error) VALUES ($1,$2,$3,$4,$5,$6)`,
      [userId, to.slice(0, 191), kind, subject.slice(0, 255), status, error ? error.slice(0, 500) : null],
    );
  } catch (e) {
    console.error("email_log", e);
  }
}

/** Runs fn after the response when possible (server actions), otherwise right away. */
function later(fn: () => Promise<void>) {
  try {
    after(fn);
  } catch {
    void fn();
  }
}

/**
 * Email a member about an event. Safe to call anywhere after the database change is committed:
 * it never throws and never slows the page.
 */
export async function notify(kind: Kind, userId: number, data: Row = {}) {
  try {
    const s = await getSettings();
    if (!s[TOGGLE[kind]]) return;
    const u = await one<{ name: string; email: string | null; code: string }>("SELECT name, email, code FROM users WHERE id = $1", [userId]);
    const to = u?.email?.trim();
    if (!to || to.endsWith(".local")) return; // demo members use @demo.esn.local
    if (!(await mailerConfigured())) return;
    const base = await siteUrl();
    const b = build(kind, s, { code: u!.code, ...data });
    const { html, text } = render(s, base, u!.name || "Member", b);
    later(async () => {
      try {
        await sendMail({ to, subject: b.subject, html, text });
        await log(userId, to, kind, b.subject, "sent");
      } catch (e) {
        console.error(`email ${kind} to user ${userId} failed`, e);
        await log(userId, to, kind, b.subject, "failed", e instanceof Error ? e.message : String(e));
      }
    });
  } catch (e) {
    console.error("notify", kind, e);
  }
}

/** Short alert to the admin address(es) from Master Settings > Email Notifications. */
export async function alertAdmin(subject: string, lines: [string, string][], href: string) {
  try {
    const s = await getSettings();
    const list = String(s.admin_alert_email || "")
      .split(/[,;\s]+/)
      .map((x) => x.trim())
      .filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x));
    if (!list.length || !(await mailerConfigured())) return;
    const base = await siteUrl();
    const { html, text } = render(s, base, "Admin", { title: subject, intro: "Action needed in the admin panel.", rows: lines, cta: { label: "Open", href } });
    const full = `[${s.site_short}] ${subject}`;
    later(async () => {
      for (const to of list) {
        try {
          await sendMail({ to, subject: full, html, text });
          await log(null, to, "admin_alert", full, "sent");
        } catch (e) {
          await log(null, to, "admin_alert", full, "failed", e instanceof Error ? e.message : String(e));
        }
      }
    });
  } catch (e) {
    console.error("alertAdmin", e);
  }
}

/** Send the code email and record it in the log too (used by registration). */
export async function sendLogged(kind: string, to: string, m: Mail & { to?: string }, userId: number | null = null) {
  try {
    await sendMail({ ...m, to });
    await log(userId, to, kind, m.subject, "sent");
  } catch (e) {
    await log(userId, to, kind, m.subject, "failed", e instanceof Error ? e.message : String(e));
    throw e;
  }
}

/**
 * Email members who reached a new rank since the last check. Ranks are reached inside activations and the
 * daily closing, so this is called after those. A counter remembers the last achievement already emailed,
 * and claiming it with a compare-and-set means two servers never send the same email twice.
 */
export async function notifyNewRanks() {
  try {
    const c = await one<{ value: number }>("SELECT value FROM counters WHERE name = 'rank_mail'");
    if (!c) return;
    const last = Number(c.value);
    const rows = await q("SELECT id, user_id, rank_name, reward_item, reward_cash FROM rank_achievements WHERE id > $1 ORDER BY id LIMIT 200", [last]);
    if (!rows.length) {
      // After "Reset all member data" the ids can start again from 1: move the marker back so new ranks are emailed.
      const m = await one<{ m: number }>("SELECT COALESCE(MAX(id), 0) AS m FROM rank_achievements");
      if (m && Number(m.m) < last) await run("UPDATE counters SET value = $2 WHERE name = 'rank_mail' AND value = $1", [last, Number(m.m)]);
      return;
    }
    const max = Number(rows[rows.length - 1].id);
    const r = await run("UPDATE counters SET value = $2 WHERE name = 'rank_mail' AND value = $1", [last, max]);
    if (r.affectedRows !== 1) return;
    for (const a of rows) await notify("rank_achieved", a.user_id, { rank: a.rank_name, gift: a.reward_item || "", cash: Number(a.reward_cash) || 0 });
  } catch (e) {
    console.error("notifyNewRanks", e);
  }
}
