import Link from "next/link";
import { LifeBuoy, KeyRound } from "lucide-react";
import { getSettings } from "@/lib/settings";
import { money, dt } from "@/lib/fmt";
import { currentUser } from "@/lib/auth";
import { Flash, Badge } from "@/components/ui";
import SupportThread from "@/components/SupportThread";
import { ticketByAccess, messages, STATUS_LABEL, canSeeFile, resetExpired } from "@/lib/support";
import { publicReplyAction, publicSetPasswordAction } from "@/app/actions/support";

export const metadata = { title: "Request status" };

const TONE: Record<string, "ok" | "warn" | "bad" | "acc" | "mute"> = {
  pending: "warn",
  approved: "acc",
  completed: "ok",
  rejected: "bad",
  open: "warn",
  answered: "acc",
  closed: "mute",
};

export default async function SupportStatus({
  searchParams,
}: {
  searchParams: Promise<{ t?: string; c?: string; new?: string; ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const s = await getSettings();
  const t = sp.t && sp.c ? await ticketByAccess(sp.t, sp.c) : null;
  const wrong = !!(sp.t && sp.c && !t);

  if (!t) {
    return (
      <div className="px-4 py-12 sm:py-16">
        <div className="mx-auto w-full max-w-[440px]">
          <span className="grad grid h-11 w-11 place-items-center rounded-xl text-white">
            <LifeBuoy size={20} />
          </span>
          <h1 className="mt-4 text-[24px] font-bold tracking-[-0.03em]">Check your request</h1>
          <p className="mt-1 text-[14px] text-mute">Enter the ticket number and tracking code you got when you sent it.</p>
          <div className="mt-5">
            <Flash sp={wrong ? { err: "Ticket not found. Check the number and tracking code." } : sp} />
          </div>
          <form className="space-y-4 rounded-2xl border border-line bg-panel p-5">
            <label className="block">
              <span className="lbl">Ticket number</span>
              <input className="inp h-11 uppercase" name="t" required placeholder="TKT-000123" defaultValue={sp.t} />
            </label>
            <label className="block">
              <span className="lbl">Tracking code</span>
              <input className="inp h-11 uppercase" name="c" required placeholder="ABCD-1234" />
            </label>
            <button className="btn btn-acc w-full">Open request</button>
          </form>
          <p className="mt-5 text-center text-[13.5px] text-mute">
            Need a new password?{" "}
            <Link href="/forgot-password" className="font-semibold text-acc hover:underline">
              Send a reset request
            </Link>
          </p>
        </div>
      </div>
    );
  }

  const [thread, me] = await Promise.all([messages(t.id), currentUser()]);
  const canOpen = await canSeeFile(me, t.payment_proof ?? "__none__");
  const expired = resetExpired(t);
  const closed = ["completed", "closed"].includes(t.status);

  return (
    <div className="px-4 py-10 sm:py-14">
      <div className="mx-auto w-full max-w-[680px] space-y-5">
        <Flash sp={sp} />

        {sp.new && (
          <div className="rounded-2xl border border-acc/40 bg-acc/[0.08] p-5">
            <div className="text-[13px] font-semibold uppercase tracking-[0.06em] text-acc">Save these details</div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-panel px-4 py-3">
                <div className="text-[12px] text-mute">Ticket number</div>
                <div className="num text-[20px] font-bold">{t.number}</div>
              </div>
              <div className="rounded-xl border border-line bg-panel px-4 py-3">
                <div className="text-[12px] text-mute">Tracking code</div>
                <div className="num text-[20px] font-bold">{sp.c}</div>
              </div>
            </div>
            <p className="mt-3 text-[13px] text-mute">
              Take a screenshot of this box or bookmark this page. You need both to check the status and set your new password.
            </p>
          </div>
        )}

        <div className="rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="num text-[13px] font-semibold text-mute">{t.number}</div>
              <h1 className="text-[20px] font-bold tracking-[-0.02em]">{t.subject}</h1>
              <div className="mt-1 text-[13px] text-mute">
                {t.member_code} · sent {dt(t.created_at)}
                {Number(t.fee) > 0 ? ` · fee ${money(t.fee, s.currency)}` : ""}
              </div>
            </div>
            <Badge tone={TONE[t.status] ?? "mute"}>{STATUS_LABEL[t.status] ?? t.status}</Badge>
          </div>

          {t.status === "pending" && (
            <p className="mt-4 rounded-xl bg-warn/10 px-4 py-3 text-[13.5px] text-warn">
              The office is checking your payment. This page updates when they reply{s.support_hours ? ` (${s.support_hours})` : ""}.
            </p>
          )}
          {t.status === "rejected" && t.admin_note && (
            <p className="mt-4 rounded-xl bg-bad/10 px-4 py-3 text-[13.5px] text-bad">Reason: {t.admin_note}</p>
          )}
          {t.status === "completed" && (
            <p className="mt-4 rounded-xl bg-ok/10 px-4 py-3 text-[13.5px] text-ok">
              Your new password is set.{" "}
              <Link href="/login" className="font-semibold underline">
                Log in
              </Link>
            </p>
          )}
        </div>

        {t.status === "approved" && !expired && (
          <form action={publicSetPasswordAction} className="space-y-4 rounded-2xl border border-acc/40 bg-panel p-5 sm:p-6">
            <input type="hidden" name="t" value={t.number} />
            <input type="hidden" name="c" value={sp.c} />
            <div className="flex items-center gap-2 text-[16px] font-semibold">
              <KeyRound size={18} className="text-acc" /> Set your new password
            </div>
            <p className="text-[13px] text-mute">
              For {t.member_code}. Use this before {dt(t.reset_expires)}.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="lbl">New password</span>
                <input className="inp h-11" type="password" name="password" required minLength={8} autoComplete="new-password" />
              </label>
              <label className="block">
                <span className="lbl">Confirm password</span>
                <input className="inp h-11" type="password" name="confirm" required minLength={8} autoComplete="new-password" />
              </label>
            </div>
            <button className="btn btn-acc w-full sm:w-auto">Save new password</button>
          </form>
        )}
        {expired && (
          <p className="rounded-xl bg-bad/10 px-4 py-3 text-[13.5px] text-bad">
            The time to set a new password has passed. Send a message below or contact {s.support_phone}.
          </p>
        )}

        <div className="rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <h2 className="mb-4 text-[15px] font-semibold">Messages</h2>
          <SupportThread messages={thread} viewer="member" canOpenFiles={canOpen} />
          {!closed && (
            <form action={publicReplyAction} className="mt-5 space-y-3 border-t border-line pt-5">
              <input type="hidden" name="t" value={t.number} />
              <input type="hidden" name="c" value={sp.c} />
              <textarea className="inp" name="body" rows={3} placeholder="Write a message to the office" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input type="file" name="file" accept="image/*,application/pdf" className="text-[12.5px] text-mute" />
                <button className="btn btn-acc">Send</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
