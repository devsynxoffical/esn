import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { dt } from "@/lib/fmt";
import { Card, Flash, Badge } from "@/components/ui";
import SupportThread from "@/components/SupportThread";
import { CATEGORIES, STATUS_LABEL, messages } from "@/lib/support";
import { memberReplyAction, memberCloseAction } from "@/app/actions/support";

export const metadata = { title: "Support ticket" };

export default async function MemberTicket({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { number } = await params;
  const sp = await searchParams;
  const me = await requireMember();
  const t = await one("SELECT * FROM support_tickets WHERE number = $1 AND user_id = $2", [decodeURIComponent(number), me.id]);
  if (!t) notFound();
  if (t.needs_member) await q("UPDATE support_tickets SET needs_member = FALSE WHERE id = $1", [t.id]);
  const thread = await messages(t.id);
  const closed = ["completed", "closed"].includes(t.status);
  return (
    <>
      <div className="mb-5">
        <Link href="/dashboard/support" className="text-[13px] font-medium text-acc hover:underline">
          ← All tickets
        </Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="num text-[13px] font-semibold text-mute">{t.number}</div>
            <h1 className="text-[22px] font-bold tracking-[-0.02em]">{t.subject}</h1>
            <div className="text-[13px] text-mute">
              {CATEGORIES[t.category] ?? t.category} · opened {dt(t.created_at)}
            </div>
          </div>
          <Badge>{STATUS_LABEL[t.status] ?? t.status}</Badge>
        </div>
      </div>
      <Flash sp={sp} />
      <Card>
        <SupportThread messages={thread} viewer="member" canOpenFiles />
        {!closed ? (
          <form action={memberReplyAction} className="mt-5 space-y-3 border-t border-line pt-5">
            <input type="hidden" name="number" value={t.number} />
            <textarea className="inp" name="body" rows={3} placeholder="Write a reply" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input type="file" name="file" accept="image/*,application/pdf" className="text-[12.5px] text-mute" />
              <div className="flex gap-2">
                {t.kind === "general" && (
                  <button formAction={memberCloseAction} className="btn btn-ghost">
                    Problem solved, close
                  </button>
                )}
                <button className="btn btn-acc">Send reply</button>
              </div>
            </div>
          </form>
        ) : (
          <p className="mt-5 border-t border-line pt-5 text-[13.5px] text-mute">
            This ticket is closed.{" "}
            <Link href="/dashboard/support" className="font-semibold text-acc hover:underline">
              Open a new ticket
            </Link>{" "}
            if you still need help.
          </p>
        )}
      </Card>
    </>
  );
}
