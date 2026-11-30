import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { q } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { dt } from "@/lib/fmt";
import { Card, PageHead, Flash, Table, Empty, Badge } from "@/components/ui";
import { CATEGORIES, STATUS_LABEL } from "@/lib/support";
import { memberCreateTicketAction } from "@/app/actions/support";

export const metadata = { title: "Support" };

export default async function MemberSupport({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const me = await requireMember();
  const s = await getSettings();
  const rows = await q(
    `SELECT t.*, (SELECT count(*) FROM support_messages m WHERE m.ticket_id = t.id) AS msgs
     FROM support_tickets t WHERE t.user_id = $1 ORDER BY t.updated_at DESC, t.id DESC LIMIT 100`,
    [me.id],
  );
  return (
    <>
      <PageHead title="Support" sub={`Ask the office anything. We reply here${s.support_hours ? ` · ${s.support_hours}` : ""}.`} />
      <Flash sp={sp} />
      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <Card title="New ticket">
          <form action={memberCreateTicketAction} className="space-y-3">
            <label className="block">
              <span className="lbl">Topic</span>
              <select className="inp" name="category">
                {Object.entries(CATEGORIES).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="lbl">Subject</span>
              <input className="inp" name="subject" required maxLength={200} placeholder="e.g. Withdrawal not received" />
            </label>
            <label className="block">
              <span className="lbl">Message</span>
              <textarea className="inp" name="body" rows={4} required placeholder="Explain the problem. Add IDs, amounts and dates." />
            </label>
            <label className="block">
              <span className="lbl">
                Attachment <span className="text-mute/70">(optional: screenshot or PDF)</span>
              </span>
              <input className="inp" type="file" name="file" accept="image/*,application/pdf" />
            </label>
            <button className="btn btn-acc w-full">Send ticket</button>
          </form>
        </Card>
        <Card title="My tickets" pad={false}>
          <div className="px-5 pb-5">
            {rows.length ? (
              <Table>
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>Subject</th>
                    <th>Status</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <Link href={`/dashboard/support/${t.number}`} className="num font-semibold text-acc">
                          {t.number}
                        </Link>
                        {t.needs_member && <span className="ml-2 inline-block h-2 w-2 rounded-full bg-bad" title="New reply" />}
                      </td>
                      <td className="max-w-[260px] truncate">{t.subject}</td>
                      <td>
                        <Badge tone={t.needs_member ? "acc" : undefined}>{STATUS_LABEL[t.status] ?? t.status}</Badge>
                      </td>
                      <td className="whitespace-nowrap text-mute">{dt(t.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <Empty>No tickets yet.</Empty>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
