import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { money, dt, pinFmt } from "@/lib/fmt";
import { Card, Flash, PageHead, Badge, Table } from "@/components/ui";
import { activateSelfAction, submitPaymentAction } from "@/app/actions/member";
import { activePaymentMethods } from "@/lib/payments";
import PaymentMethods from "@/components/PaymentMethods";

export default async function Activate({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const me = await requireMember();
  const s = await getSettings();
  const inactive = me.status !== "active";
  const [methods, requests] = await Promise.all([
    inactive ? activePaymentMethods() : Promise.resolve([]),
    q(
      `SELECT r.*, e.code AS pin, e.status AS pin_status, p.name AS plan_name FROM epin_requests r
       LEFT JOIN epins e ON e.id = r.epin_id LEFT JOIN plans p ON p.id = r.plan_id
       WHERE r.user_id = $1 ORDER BY r.id DESC LIMIT 20`,
      [me.id],
    ),
  ]);
  const pending = requests.find((r) => r.status === "pending");
  const ready = requests.find((r) => r.status === "approved" && r.pin_status === "unused");
  const price = money(me.plan_price, s.currency);

  if (!inactive)
    return (
      <>
        <PageHead title="Activate your ID" sub={`ID ${me.code} · Plan: ${me.plan_name ?? "None"}`} />
        <Flash sp={sp} />
        <Card>
          <p className="text-sm">Your ID is already active. 🎉</p>
        </Card>
        <History rows={requests} cur={s.currency} />
      </>
    );

  return (
    <>
      <PageHead title="Activate your ID" sub={`ID ${me.code} · Plan: ${me.plan_name ?? "None"} · ${price}`} />
      <Flash sp={sp} />

      <ol className="mb-4 grid gap-2 text-sm sm:grid-cols-3">
        {[
          ["1", "Pay online", `Send ${price} to one of the accounts below (scan the QR code).`],
          ["2", "Upload the proof", "Enter the transaction ID and upload the payment screenshot."],
          ["3", "Get your E-Pin", me.email ? `After approval, your E-Pin is emailed to ${me.email} and shown here.` : "After approval, your E-Pin is shown here."],
        ].map(([n, t, d]) => (
          <li key={n} className="flex gap-3 rounded-xl border border-line bg-panel p-3">
            <span className="grad flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white">{n}</span>
            <span>
              <b className="block">{t}</b>
              <span className="text-[13px] text-mute">{d}</span>
            </span>
          </li>
        ))}
      </ol>

      {ready && (
        <div className="mb-4 rounded-xl border border-ok/40 bg-ok/10 p-4">
          <div className="text-sm font-semibold text-ok">Payment {ready.number} approved. Your E-Pin:</div>
          <div className="mt-1 font-mono text-xl font-bold tracking-widest">{pinFmt(ready.pin)}</div>
          <p className="mt-1 text-xs text-mute">Enter it below to activate your ID now.</p>
        </div>
      )}
      {pending && (
        <div className="mb-4 rounded-xl border border-warn/40 bg-warn/10 p-4 text-sm">
          <b className="text-warn">Payment {pending.number} is being checked.</b>{" "}
          <span className="text-mute">
            Sent {dt(pending.created_at)} · {pending.payment_method} · TID {pending.payment_ref}. You will get your E-Pin
            {me.email ? " by email" : ""} as soon as the office approves it{s.support_hours ? ` (${s.support_hours})` : ""}.
          </span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Enter your 16-digit E-Pin">
          <form action={activateSelfAction} className="space-y-4">
            <input
              className="inp text-center font-mono text-lg tracking-widest"
              name="pin"
              inputMode="numeric"
              placeholder="0000-0000-0000-0000"
              defaultValue={ready ? pinFmt(ready.pin) : undefined}
              required
              maxLength={19}
            />
            <button className="btn btn-acc w-full py-3">Activate Now</button>
          </form>
          <p className="mt-3 text-xs text-mute">
            Got an E-Pin from your sponsor? Enter it here too. Your sponsor can also activate you from their E-Pin wallet.
          </p>
        </Card>

        <Card title="Send your payment proof">
          {pending ? (
            <p className="text-sm text-mute">
              You already sent payment {pending.number}. Please wait for the approval. Need help?{" "}
              <Link href="/dashboard/support" className="font-semibold text-acc hover:underline">
                Open a support ticket
              </Link>
              .
            </p>
          ) : methods.length === 0 ? (
            <p className="text-sm text-mute">Online payment is not set up yet. Contact support on {s.support_phone}.</p>
          ) : (
            <form action={submitPaymentAction} className="space-y-3">
              <label className="block">
                <span className="lbl">I paid with</span>
                <select className="inp" name="method" required defaultValue="">
                  <option value="" disabled>
                    Choose…
                  </option>
                  {methods.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="lbl">Transaction ID (TID)</span>
                <input className="inp font-mono" name="ref" required minLength={4} maxLength={100} placeholder="e.g. 0123456789" />
              </label>
              <label className="block">
                <span className="lbl">Payment screenshot</span>
                <input className="inp" type="file" name="proof" accept="image/*,application/pdf" required />
              </label>
              <label className="block">
                <span className="lbl">Note (optional)</span>
                <input className="inp" name="note" maxLength={500} placeholder="Sender name or number" />
              </label>
              <button className="btn btn-acc w-full py-3">Send for approval ({price})</button>
            </form>
          )}
        </Card>

        {methods.length > 0 && (
          <Card title={`Pay ${price} to one of these accounts`} className="lg:col-span-2">
            <PaymentMethods methods={methods} />
          </Card>
        )}
      </div>
      <History rows={requests} cur={s.currency} />
    </>
  );
}

function History({ rows, cur }: { rows: Row[]; cur: string }) {
  if (!rows.length) return null;
  return (
    <Card title="My payments" className="mt-4">
      <Table>
        <thead>
          <tr>
            <th>Request</th>
            <th>Amount</th>
            <th>Paid with</th>
            <th>Sent</th>
            <th>Status</th>
            <th>E-Pin</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="font-mono">{r.number}</td>
              <td>{money(r.amount, cur)}</td>
              <td>
                {r.payment_method}
                <div className="font-mono text-xs text-mute">{r.payment_ref}</div>
              </td>
              <td className="whitespace-nowrap text-xs text-mute">{dt(r.created_at)}</td>
              <td>
                <Badge>{r.status}</Badge>
                {r.status === "rejected" && r.admin_note && <div className="text-xs text-bad">{r.admin_note}</div>}
              </td>
              <td className="font-mono text-xs">{r.pin ? `${pinFmt(r.pin)} (${r.pin_status})` : "-"}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}
