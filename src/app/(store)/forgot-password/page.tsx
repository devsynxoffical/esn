import Link from "next/link";
import { KeyRound, Upload, ShieldCheck } from "lucide-react";
import { getSettings } from "@/lib/settings";
import { money } from "@/lib/fmt";
import { Flash } from "@/components/ui";
import { submitResetAction } from "@/app/actions/support";
import { activePaymentMethods } from "@/lib/payments";
import PaymentMethods from "@/components/PaymentMethods";

export const metadata = { title: "Forgot password" };

export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const s = await getSettings();
  const fee = Number(s.password_reset_fee) || 0;
  const methods = await activePaymentMethods();
  const methodNames = methods.length ? methods.map((m) => String(m.name)) : s.withdrawal_methods;

  if (!s.password_reset_enabled) {
    return (
      <div className="mx-auto max-w-lg px-5 py-20 text-center">
        <h1 className="text-[26px] font-bold tracking-[-0.03em]">Forgot your password?</h1>
        <p className="mt-3 text-mute">
          Please contact the office on <b className="text-fg">{s.support_phone}</b> and we will reset it for you.
        </p>
        <Link href="/login" className="btn btn-ghost mt-6">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <div className="px-4 py-10 sm:py-14">
      <div className="mx-auto w-full max-w-[640px]">
        <div className="flex items-center gap-3">
          <span className="grad grid h-11 w-11 place-items-center rounded-xl text-white">
            <KeyRound size={20} />
          </span>
          <div>
            <h1 className="text-[24px] font-bold tracking-[-0.03em] sm:text-[26px]">Forgot password</h1>
            <p className="text-[14px] text-mute">
              Already sent a request?{" "}
              <Link href="/support/status" className="font-semibold text-acc hover:underline">
                Check its status
              </Link>
            </p>
          </div>
        </div>

        <div className="mt-6">
          <Flash sp={sp} />
        </div>

        {fee > 0 && (
          <div className="rounded-2xl border border-acc/30 bg-acc/[0.07] p-5">
            <div className="text-[13px] font-semibold uppercase tracking-[0.06em] text-acc">Step 1: Pay the reset fee</div>
            <div className="num mt-1 text-[26px] font-bold tracking-[-0.02em]">{money(fee, s.currency)}</div>
            <p className="mt-1 text-[13.5px] text-mute">
              Send the fee to any of these company accounts (scan the QR code or use the account number), then take a screenshot:
            </p>
            <div className="mt-3">
              <PaymentMethods methods={methods} fallback={String(s.payment_accounts || "")} />
            </div>
          </div>
        )}

        <form action={submitResetAction} className="mt-5 space-y-4 rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <div className="text-[13px] font-semibold uppercase tracking-[0.06em] text-acc">
            {fee > 0 ? "Step 2: Send your request" : "Send your request"}
          </div>
          <label className="block">
            <span className="lbl">Member ID or registered mobile number</span>
            <input className="inp h-11 uppercase" name="member" required placeholder="ESN10001 or 03001234567" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="lbl">Your full name</span>
              <input className="inp h-11" name="name" required autoComplete="name" />
            </label>
            <label className="block">
              <span className="lbl">Mobile to contact you</span>
              <input className="inp h-11" name="phone" required inputMode="tel" placeholder="03001234567" />
            </label>
          </div>
          {fee > 0 && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="lbl">Paid with</span>
                  <select className="inp h-11" name="method" required>
                    {methodNames.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="lbl">Transaction ID</span>
                  <input className="inp h-11" name="ref" required placeholder="e.g. 12345678901" />
                </label>
              </div>
              <label className="block">
                <span className="lbl">Payment screenshot</span>
                <span className="flex items-center gap-3 rounded-[10px] border border-dashed border-line bg-input px-3 py-3">
                  <Upload size={18} className="shrink-0 text-acc" />
                  <input type="file" name="screenshot" accept="image/*" required className="w-full text-[13px] text-mute file:mr-3 file:rounded-md file:border-0 file:bg-acc file:px-3 file:py-1.5 file:text-[12.5px] file:font-semibold file:text-white" />
                </span>
                <span className="mt-1.5 block text-[12px] text-mute">JPG, PNG or WEBP, up to 5 MB. Only the office can see it.</span>
              </label>
            </>
          )}
          <label className="block">
            <span className="lbl">
              Message <span className="text-mute/70">(optional)</span>
            </span>
            <textarea className="inp" name="note" rows={2} placeholder="Anything the office should know" />
          </label>
          <button className="btn btn-acc btn-lg w-full">Send request</button>
          <p className="flex items-start gap-2 text-[12.5px] text-mute">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-ok" />
            The office checks your payment, then you set a new password yourself. You will get a ticket number and a tracking
            code: keep them safe.
          </p>
        </form>
        <p className="mt-5 text-center text-[13.5px] text-mute">
          Remembered it?{" "}
          <Link href="/login" className="font-semibold text-acc hover:underline">
            Log in
          </Link>
          {s.support_hours ? ` · Support: ${s.support_hours}` : ""}
        </p>
      </div>
    </div>
  );
}
