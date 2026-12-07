import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q, one } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { money, dt, pinFmt } from "@/lib/fmt";
import { Card, PageHead, Flash, Table, Badge, Empty, Pager, Stat } from "@/components/ui";
import { paymentRequestAction } from "@/app/actions/admin";

const PER = 100;
const TABS = ["pending", "approved", "rejected", "all"];

export default async function Payments({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string; status?: string; page?: string }>;
}) {
  const sp = await searchParams;
  await requireAdmin();
  const s = await getSettings();
  const cur = s.currency;
  const status = TABS.includes(sp.status || "") ? sp.status! : "pending";
  const page = Math.max(1, Number(sp.page) || 1);
  const back = `/admin/payments?status=${status}${page > 1 ? `&page=${page}` : ""}`;
  const [rows, t] = await Promise.all([
    q(
      `SELECT r.*, u.code, u.name, u.phone, u.email, p.name AS plan_name, e.code AS pin, e.status AS pin_status, a.name AS admin_name,
         (SELECT count(*) FROM epin_requests d WHERE d.payment_ref = r.payment_ref AND d.id <> r.id) AS dup
       FROM epin_requests r JOIN users u ON u.id = r.user_id LEFT JOIN plans p ON p.id = r.plan_id
       LEFT JOIN epins e ON e.id = r.epin_id LEFT JOIN users a ON a.id = r.handled_by
       WHERE ($1 = 'all' OR r.status = $1) ORDER BY r.id ${status === "pending" ? "ASC" : "DESC"} LIMIT $2 OFFSET $3`,
      [status, PER + 1, (page - 1) * PER],
    ),
    one(`SELECT count(CASE WHEN status='pending' THEN 1 END) AS n, coalesce(sum(CASE WHEN status='pending' THEN amount END),0) AS pend,
           count(CASE WHEN status='approved' AND handled_at >= CURRENT_DATE THEN 1 END) AS today,
           coalesce(sum(CASE WHEN status='approved' THEN amount END),0) AS total
         FROM epin_requests`),
  ]);

  return (
    <>
      <PageHead
        title="Payment Approvals"
        sub="Members pay online and upload the screenshot. Check the money arrived in your account, then approve: the E-Pin is created and emailed to the member."
        actions={TABS.map((x) => (
          <Link key={x} href={`/admin/payments?status=${x}`} className={`btn capitalize ${status === x ? "btn-acc" : "btn-ghost"}`}>
            {x}
          </Link>
        ))}
      />
      <Flash sp={sp} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat hero label="Waiting for approval" value={t!.n} />
        <Stat label="Pending amount" value={money(t!.pend, cur)} tone="warn" />
        <Stat label="Approved today" value={t!.today} tone="ok" />
        <Stat label="Approved (all time)" value={money(t!.total, cur)} tone="ok" />
      </div>
      <Card className="mt-4">
        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <th>Request</th>
                <th>Member</th>
                <th>Amount</th>
                <th>Payment</th>
                <th>Proof</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, PER).map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="font-mono font-semibold">{r.number}</div>
                    <div className="whitespace-nowrap text-xs text-mute">{dt(r.created_at)}</div>
                  </td>
                  <td>
                    <Link href={`/admin/members/${r.code}`} className="font-semibold hover:text-acc">
                      {r.name}
                    </Link>
                    <div className="text-xs text-mute">
                      {r.code} · {r.phone}
                    </div>
                    <div className="text-xs text-mute">{r.email || "no email"}</div>
                  </td>
                  <td>
                    <div className="font-bold">{money(r.amount, cur)}</div>
                    <div className="text-xs text-mute">{r.plan_name}</div>
                  </td>
                  <td>
                    <div className="font-semibold">{r.payment_method}</div>
                    <div className="font-mono text-xs">TID {r.payment_ref}</div>
                    {Number(r.dup) > 0 && <div className="text-xs font-semibold text-bad">⚠ TID used in {r.dup} other request(s)</div>}
                    {r.note && <div className="text-xs text-mute">{r.note}</div>}
                  </td>
                  <td>
                    {r.payment_proof ? (
                      <a href={r.payment_proof} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                        View screenshot
                      </a>
                    ) : (
                      <span className="text-xs text-mute">none</span>
                    )}
                  </td>
                  <td>
                    <Badge>{r.status}</Badge>
                    {r.pin && (
                      <div className="font-mono text-xs">
                        {pinFmt(r.pin)} ({r.pin_status})
                      </div>
                    )}
                    {r.admin_note && <div className="text-xs text-mute">{r.admin_note}</div>}
                    {r.admin_name && (
                      <div className="text-xs text-mute">
                        by {r.admin_name} · {dt(r.handled_at)}
                      </div>
                    )}
                  </td>
                  <td>
                    {r.status === "pending" && (
                      <div className="flex min-w-[220px] flex-col gap-2">
                        <form action={paymentRequestAction}>
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="_back" value={back} />
                          <button name="do" value="approve" className="btn btn-ok btn-sm w-full">
                            Approve &amp; send E-Pin
                          </button>
                        </form>
                        <form action={paymentRequestAction} className="flex gap-1">
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="_back" value={back} />
                          <input className="inp py-1 text-xs" name="reason" placeholder="Reason to reject" required minLength={3} />
                          <button name="do" value="reject" className="btn btn-bad btn-sm">
                            Reject
                          </button>
                        </form>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Empty>{status === "pending" ? "No payments waiting. New ones appear here as members upload proof." : "Nothing here."}</Empty>
        )}
        <Pager page={page} hasMore={rows.length > PER} base={`/admin/payments?status=${status}`} />
      </Card>
    </>
  );
}
