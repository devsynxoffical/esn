import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { DEMO_PASSWORD, DEMO_EMAIL_DOMAIN } from "@/lib/demo";
import { money, dt } from "@/lib/fmt";
import { Card, PageHead, Flash, Table, Badge, Empty } from "@/components/ui";
import { generateDemoAction, resetDataAction, testEmailAction, saveEmailSettingsAction } from "@/app/actions/admin";
import { mailerConfig, maskKey, DEFAULT_FROM } from "@/lib/mailer";
import { getSettings } from "@/lib/settings";

export const maxDuration = 300;

export default async function Tools({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const admin = await requireAdmin();
  const s = await getSettings();
  const mc = await mailerConfig();
  const mails = await q("SELECT * FROM email_log ORDER BY id DESC LIMIT 15");
  const demo = await q(
    `SELECT u.code, u.name, u.phone, u.status, u.left_count, u.right_count, u.earning_balance
     FROM users u WHERE u.email LIKE $1 ORDER BY u.total_earned DESC, u.id LIMIT 12`,
    [`%@${DEMO_EMAIL_DOMAIN}`],
  );
  return (
    <>
      <PageHead title="Testing Tools" sub="Fill the system with realistic demo data to test every screen, then reset before going live." />
      <Flash sp={sp} />
      <Card title="Email" className="mb-4">
        <div className="text-[13.5px]">
          <div className="flex flex-wrap items-center gap-2">
            Sending:{" "}
            {mc.kind ? <Badge tone="ok">{mc.kind === "resend" ? "Resend API" : "SMTP"}</Badge> : <Badge tone="bad">not set up</Badge>}
            · Email code at sign-up:{" "}
            {s.email_verification && mc.kind ? <Badge tone="ok">on</Badge> : <Badge tone="warn">off</Badge>}
            {mc.kind && (
              <span className="text-mute">
                · From <b className="text-fg">{mc.from}</b>
              </span>
            )}
          </div>
          <p className="mt-2 max-w-2xl text-mute">
            {mc.kind
              ? "Members get emails for sign-up codes, welcome, payment approval with the E-Pin, activation, withdrawals, password resets, support replies, orders and ranks. Choose which ones in Master Settings > Email Notifications."
              : "Paste your Resend API key below and save. Until then members register without an email code."}
          </p>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <form action={saveEmailSettingsAction} className="grid gap-3 rounded-xl border border-line p-4">
            <div className="font-semibold">Email settings (Resend)</div>
            <label className="block min-w-0">
              <span className="lbl">Resend API key</span>
              <input
                className="inp font-mono"
                name="resend_key"
                type="password"
                autoComplete="off"
                placeholder={mc.kind === "resend" ? `Saved: ${maskKey(mc.resendKey)} (leave empty to keep)` : "re_..."}
              />
            </label>
            <label className="block min-w-0">
              <span className="lbl">From (must use your verified domain)</span>
              <input className="inp" name="from" defaultValue={mc.from} placeholder={DEFAULT_FROM} />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn btn-acc">Save &amp; check</button>
              {mc.source === "admin" && (
                <button name="do" value="remove" className="btn btn-ghost" formNoValidate>
                  Remove key
                </button>
              )}
            </div>
            <p className="text-[12.5px] text-mute">
              The key is checked with Resend before saving and is never shown again.{" "}
              {mc.source === "env" && "Right now the key comes from the server environment variables; a key saved here takes priority."}
            </p>
          </form>
          <form action={testEmailAction} className="grid content-start gap-3 rounded-xl border border-line p-4">
            <div className="font-semibold">Send a test email</div>
            <label className="block min-w-0">
              <span className="lbl">Send to</span>
              <input className="inp" name="to" type="email" required defaultValue={admin.email ?? ""} placeholder="you@example.com" />
            </label>
            <div>
              <button className="btn btn-ghost" disabled={!mc.kind}>
                Send test
              </button>
            </div>
            <p className="text-[12.5px] text-mute">Check the inbox and the spam folder. The email looks exactly like a sign-up code email.</p>
          </form>
        </div>
        <div className="mt-4">
          <div className="mb-2 font-semibold">Recent emails</div>
          {mails.length ? (
            <Table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>To</th>
                  <th>Type</th>
                  <th>Subject</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {mails.map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap text-xs text-mute">{dt(m.created_at)}</td>
                    <td className="text-xs">{m.to_email}</td>
                    <td className="text-xs">{m.kind.replace(/_/g, " ")}</td>
                    <td className="text-xs">{m.subject}</td>
                    <td>
                      <Badge tone={m.status === "sent" ? "ok" : "bad"}>{m.status}</Badge>
                      {m.error && <div className="max-w-xs text-xs text-bad">{m.error}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <Empty>No emails sent yet.</Empty>
          )}
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Generate demo data">
          <p className="mb-4 text-[13.5px] text-mute">
            Creates members spread over the last 14 days (placed with spillover), runs the daily closings with capping and
            flush-out, rank rewards, withdrawals (paid and pending), dispatch orders, E-Pins and fund transfers.
          </p>
          <form action={generateDemoAction} className="flex flex-wrap items-end gap-3">
            <label className="block w-40">
              <span className="lbl">Number of members</span>
              <input className="inp" name="count" type="number" min={5} max={200} defaultValue={100} />
            </label>
            <button className="btn btn-acc">Generate demo data</button>
          </form>
          <p className="mt-3 text-[12.5px] text-mute">Takes 10 to 60 seconds. You can run it more than once.</p>
        </Card>
        <Card title="Reset all member data">
          <p className="mb-4 text-[13.5px] text-mute">
            Deletes <b className="text-fg">all</b> members, wallets, pairs, E-Pins, orders, invoices and withdrawals, and recreates
            the company top ID. Settings, plans, ranks, company products, training and admin logins are kept.{" "}
            <b className="text-bad">This cannot be undone.</b>
          </p>
          <form action={resetDataAction} className="flex flex-wrap items-end gap-3">
            <label className="block w-48">
              <span className="lbl">Type RESET to confirm</span>
              <input className="inp" name="confirm" autoComplete="off" placeholder="RESET" required />
            </label>
            <button className="btn btn-bad">Delete member data</button>
          </form>
        </Card>
      </div>
      <Card title="Demo member logins" action={<Link href="/admin/members">All members</Link>} className="mt-4">
        <p className="mb-3 text-[13.5px] text-mute">
          Every demo member uses the password <b className="font-mono text-fg">{DEMO_PASSWORD}</b>. Log in at /login with the
          member ID or mobile number.
        </p>
        {demo.length ? (
          <Table>
            <thead>
              <tr>
                <th>Member ID</th>
                <th>Name</th>
                <th>Mobile</th>
                <th>L / R</th>
                <th>Wallet</th>
                <th className="text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {demo.map((d) => (
                <tr key={d.code}>
                  <td className="font-mono text-[12.5px]">{d.code}</td>
                  <td>{d.name}</td>
                  <td className="font-mono text-[12.5px]">{d.phone}</td>
                  <td className="num">
                    {d.left_count} / {d.right_count}
                  </td>
                  <td className="num">{money(d.earning_balance)}</td>
                  <td className="text-right">
                    <Badge>{d.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Empty>No demo members yet. Generate demo data above.</Empty>
        )}
      </Card>
    </>
  );
}
