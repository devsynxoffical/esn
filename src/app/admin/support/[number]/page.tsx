import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, XCircle, ExternalLink } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { money, dt } from "@/lib/fmt";
import { Card, Flash, Badge } from "@/components/ui";
import SupportThread from "@/components/SupportThread";
import { CATEGORIES, STATUS_LABEL, messages } from "@/lib/support";
import {
  adminReplyAction,
  adminApproveResetAction,
  adminRejectResetAction,
  adminTicketStatusAction,
} from "@/app/actions/support";

export const metadata = { title: "Support ticket" };

export default async function AdminTicket({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { number } = await params;
  const sp = await searchParams;
  await requireAdmin();
  const s = await getSettings();
  const t = await one(
    `SELECT t.*, u.name AS member_name, u.phone AS member_phone, u.status AS member_status, u.cnic AS member_cnic,
            h.name AS handler
     FROM support_tickets t LEFT JOIN users u ON u.id = t.user_id LEFT JOIN users h ON h.id = t.handled_by
     WHERE t.number = $1`,
    [decodeURIComponent(number)],
  );
  if (!t) notFound();
  const [thread, history] = await Promise.all([
    messages(t.id),
    t.user_id
      ? q("SELECT number, kind, status, created_at FROM support_tickets WHERE user_id = $1 AND id <> $2 ORDER BY id DESC LIMIT 5", [
          t.user_id,
          t.id,
        ])
      : Promise.resolve([]),
  ]);
  const reset = t.kind === "password_reset";
  const closed = ["completed", "closed"].includes(t.status);
  const phoneMatches = t.member_phone && t.phone && t.member_phone === t.phone;

  return (
    <>
      <div className="mb-5">
        <Link href="/admin/support" className="text-[13px] font-medium text-acc hover:underline">
          ← Support desk
        </Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="num text-[13px] font-semibold text-mute">{t.number}</div>
            <h1 className="text-[22px] font-bold tracking-[-0.02em]">{t.subject}</h1>
            <div className="text-[13px] text-mute">
              {reset ? "Password reset" : (CATEGORIES[t.category] ?? t.category)} · opened {dt(t.created_at)}
              {t.handler ? ` · handled by ${t.handler}` : ""}
            </div>
          </div>
          <Badge>{STATUS_LABEL[t.status] ?? t.status}</Badge>
        </div>
      </div>
      <Flash sp={sp} />

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          {reset && t.status === "pending" && (
            <Card title="Verify the payment">
              <p className="mb-4 text-[13.5px] text-mute">
                Check that {money(t.fee, s.currency)} arrived in the company account with transaction ID{" "}
                <b className="font-mono text-fg">{t.payment_ref ?? "N/A"}</b>. Calling the registered mobile{" "}
                <b className="text-fg">{t.member_phone ?? "N/A"}</b> before approving is recommended.
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <form action={adminApproveResetAction} className="space-y-2 rounded-xl border border-ok/30 bg-ok/[0.06] p-4">
                  <input type="hidden" name="number" value={t.number} />
                  <input className="inp" name="note" placeholder="Note to member (optional)" />
                  <button className="btn btn-ok w-full">
                    <CheckCircle2 size={16} /> Approve payment
                  </button>
                  <p className="text-[12px] text-mute">The member then sets a new password from the status page.</p>
                </form>
                <form action={adminRejectResetAction} className="space-y-2 rounded-xl border border-bad/30 bg-bad/[0.06] p-4">
                  <input type="hidden" name="number" value={t.number} />
                  <input className="inp" name="reason" required placeholder="Reason, e.g. payment not received" />
                  <button className="btn btn-bad w-full">
                    <XCircle size={16} /> Reject
                  </button>
                  <p className="text-[12px] text-mute">The member sees this reason.</p>
                </form>
              </div>
            </Card>
          )}
          {reset && t.status === "approved" && (
            <Card>
              <p className="text-[13.5px]">
                Approved. Waiting for the member to set a new password (until {dt(t.reset_expires)}).
              </p>
              <form action={adminRejectResetAction} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="number" value={t.number} />
                <input className="inp max-w-xs" name="reason" required placeholder="Reason to cancel" />
                <button className="btn btn-bad btn-sm">Cancel approval</button>
              </form>
            </Card>
          )}

          <Card title="Conversation">
            <SupportThread messages={thread} viewer="admin" canOpenFiles />
            {!closed && (
              <form action={adminReplyAction} className="mt-5 space-y-3 border-t border-line pt-5">
                <input type="hidden" name="number" value={t.number} />
                <textarea className="inp" name="body" rows={3} placeholder="Reply to the member" />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <input type="file" name="file" accept="image/*,application/pdf" className="text-[12.5px] text-mute" />
                  <div className="flex gap-2">
                    {!reset && (
                      <button formAction={adminTicketStatusAction} name="to" value="closed" className="btn btn-ghost">
                        Close ticket
                      </button>
                    )}
                    <button className="btn btn-acc">Send reply</button>
                  </div>
                </div>
              </form>
            )}
            {closed && !reset && (
              <form action={adminTicketStatusAction} className="mt-5 border-t border-line pt-5">
                <input type="hidden" name="number" value={t.number} />
                <button name="to" value="open" className="btn btn-ghost btn-sm">
                  Reopen ticket
                </button>
              </form>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          {reset && (
            <Card title="Payment">
              <dl className="space-y-2 text-[13.5px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-mute">Fee</dt>
                  <dd className="font-semibold">{money(t.fee, s.currency)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-mute">Method</dt>
                  <dd>{t.payment_method ?? "N/A"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-mute">Transaction ID</dt>
                  <dd className="font-mono">{t.payment_ref ?? "N/A"}</dd>
                </div>
              </dl>
              {t.payment_proof ? (
                <a href={t.payment_proof} target="_blank" rel="noreferrer" className="mt-4 block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={t.payment_proof} alt="Payment screenshot" className="max-h-[420px] w-full rounded-lg border border-line object-contain" />
                  <span className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-acc">
                    <ExternalLink size={14} /> Open full size
                  </span>
                </a>
              ) : (
                <p className="mt-4 text-[13px] text-mute">No screenshot attached.</p>
              )}
            </Card>
          )}
          <Card title="Member">
            <dl className="space-y-2 text-[13.5px]">
              <div className="flex justify-between gap-3">
                <dt className="text-mute">ID</dt>
                <dd>
                  {t.member_code ? (
                    <Link href={`/admin/members/${t.member_code}`} className="font-mono font-semibold text-acc">
                      {t.member_code}
                    </Link>
                  ) : (
                    "N/A"
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-mute">Name on account</dt>
                <dd className="text-right">{t.member_name ?? "N/A"}</dd>
              </div>
              {reset && (
                <div className="flex justify-between gap-3">
                  <dt className="text-mute">Name given</dt>
                  <dd className="text-right">{t.contact_name ?? "N/A"}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-mute">Registered mobile</dt>
                <dd>{t.member_phone ?? "N/A"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-mute">Contact mobile</dt>
                <dd>
                  {t.phone ?? "N/A"}{" "}
                  {reset && t.phone && <Badge tone={phoneMatches ? "ok" : "warn"}>{phoneMatches ? "matches" : "different"}</Badge>}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-mute">CNIC</dt>
                <dd>{t.member_cnic ?? "N/A"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-mute">Status</dt>
                <dd>{t.member_status ? <Badge>{t.member_status}</Badge> : "N/A"}</dd>
              </div>
            </dl>
            {history.length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-mute">Other tickets</div>
                {history.map((h) => (
                  <Link key={h.number} href={`/admin/support/${h.number}`} className="flex justify-between py-1 text-[13px] hover:text-acc">
                    <span className="font-mono">{h.number}</span>
                    <span className="text-mute">{STATUS_LABEL[h.status] ?? h.status}</span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
