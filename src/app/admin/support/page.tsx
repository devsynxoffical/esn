import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q, one } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { money, dt } from "@/lib/fmt";
import { Card, PageHead, Flash, Table, Empty, Badge, Stat, Pager } from "@/components/ui";
import { STATUS_LABEL, CATEGORIES } from "@/lib/support";

export const metadata = { title: "Support desk" };
const PER = 40;

const TABS: [string, string][] = [
  ["action", "Needs action"],
  ["reset", "Password resets"],
  ["general", "Member tickets"],
  ["all", "All"],
];

export default async function AdminSupport({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string; page?: string; ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  await requireAdmin();
  const s = await getSettings();
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "action";
  const term = (sp.q || "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  const where =
    tab === "action"
      ? "t.needs_admin AND t.status NOT IN ('completed','closed','rejected')"
      : tab === "reset"
        ? "t.kind = 'password_reset'"
        : tab === "general"
          ? "t.kind = 'general'"
          : "1=1";
  const [rows, stats] = await Promise.all([
    q(
      `SELECT t.*, u.name AS member_name FROM support_tickets t LEFT JOIN users u ON u.id = t.user_id
       WHERE ${where} AND ($1 = '' OR t.number LIKE CONCAT('%', $1, '%') OR t.member_code LIKE CONCAT('%', $1, '%')
         OR t.phone LIKE CONCAT('%', $1, '%') OR t.payment_ref LIKE CONCAT('%', $1, '%') OR t.subject LIKE CONCAT('%', $1, '%'))
       ORDER BY t.needs_admin DESC, t.updated_at DESC, t.id DESC LIMIT $2 OFFSET $3`,
      [term, PER + 1, (page - 1) * PER],
    ),
    one(`SELECT
        count(CASE WHEN needs_admin AND status NOT IN ('completed','closed','rejected') THEN 1 END) AS action,
        count(CASE WHEN kind = 'password_reset' AND status = 'pending' THEN 1 END) AS resets,
        count(CASE WHEN kind = 'general' AND status IN ('open','answered') THEN 1 END) AS open_general,
        coalesce(sum(CASE WHEN kind = 'password_reset' AND status IN ('approved','completed') THEN fee END), 0) AS fees
      FROM support_tickets`),
  ]);
  return (
    <>
      <PageHead
        title="Support Desk"
        sub="Password reset requests (with payment screenshots) and member help tickets."
        actions={
          <form className="flex gap-2">
            <input type="hidden" name="tab" value={tab} />
            <input className="inp w-56" name="q" defaultValue={term} placeholder="Ticket, ID, mobile, transaction" />
            <button className="btn btn-ghost">Search</button>
          </form>
        }
      />
      <Flash sp={sp} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Needs action" value={String(stats?.action ?? 0)} hero />
        <Stat label="Resets to verify" value={String(stats?.resets ?? 0)} tone="warn" sub="Payment screenshots" />
        <Stat label="Open member tickets" value={String(stats?.open_general ?? 0)} />
        <Stat label="Reset fees collected" value={money(stats?.fees ?? 0, s.currency)} tone="ok" sub="Approved requests" />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/admin/support?tab=${k}`} className={`btn btn-sm ${tab === k ? "btn-acc" : "btn-ghost"}`}>
            {l}
          </Link>
        ))}
      </div>
      <Card pad={false}>
        <div className="px-5 py-4">
          {rows.length ? (
            <Table>
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Type</th>
                  <th>Member</th>
                  <th>Subject / payment</th>
                  <th>Status</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PER).map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link href={`/admin/support/${t.number}`} className="num font-semibold text-acc">
                        {t.number}
                      </Link>
                      {t.needs_admin && !["completed", "closed", "rejected"].includes(t.status) && (
                        <span className="ml-2 inline-block h-2 w-2 rounded-full bg-bad" title="Needs action" />
                      )}
                    </td>
                    <td>
                      <Badge tone={t.kind === "password_reset" ? "acc" : "mute"}>
                        {t.kind === "password_reset" ? "Password reset" : (CATEGORIES[t.category] ?? "Ticket")}
                      </Badge>
                    </td>
                    <td>
                      <div className="font-mono text-[12.5px]">{t.member_code ?? "N/A"}</div>
                      <div className="text-[12px] text-mute">{t.member_name ?? t.contact_name}</div>
                    </td>
                    <td className="max-w-[280px]">
                      {t.kind === "password_reset" ? (
                        <span className="text-[13px]">
                          {money(t.fee, s.currency)} · {t.payment_method ?? "N/A"} · <span className="font-mono">{t.payment_ref ?? "N/A"}</span>
                        </span>
                      ) : (
                        <span className="block truncate">{t.subject}</span>
                      )}
                    </td>
                    <td>
                      <Badge>{STATUS_LABEL[t.status] ?? t.status}</Badge>
                    </td>
                    <td className="whitespace-nowrap text-mute">{dt(t.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <Empty>{tab === "action" ? "All caught up. Nothing needs action." : "No tickets."}</Empty>
          )}
          <Pager page={page} hasMore={rows.length > PER} base={`/admin/support?tab=${tab}&q=${encodeURIComponent(term)}`} />
        </div>
      </Card>
    </>
  );
}
