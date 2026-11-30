import Link from "next/link";
import { MailCheck } from "lucide-react";
import { Flash } from "@/components/ui";
import ResendButton from "@/components/ResendButton";
import { pendingByToken, maskEmail, secondsUntilResend, CODE_MINUTES } from "@/lib/registration";
import { verifySignupAction, resendSignupCodeAction } from "@/app/actions/public";

export const metadata = { title: "Verify your email" };

export default async function VerifyEmail({ searchParams }: { searchParams: Promise<{ t?: string; ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const p = sp.t ? await pendingByToken(sp.t) : null;

  if (!p) {
    return (
      <div className="mx-auto max-w-md px-5 py-20 text-center">
        <h1 className="text-[24px] font-bold tracking-[-0.03em]">This sign-up has expired</h1>
        <p className="mt-2 text-mute">Codes are valid for {CODE_MINUTES} minutes. Please fill in the form again, it only takes a minute.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/register" className="btn btn-acc">
            Register again
          </Link>
          <Link href="/login" className="btn btn-ghost">
            Log in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 py-12 sm:py-16">
      <div className="mx-auto w-full max-w-[440px]">
        <span className="grad grid h-12 w-12 place-items-center rounded-xl text-white">
          <MailCheck size={22} />
        </span>
        <h1 className="mt-4 text-[26px] font-bold tracking-[-0.03em]">Check your email</h1>
        <p className="mt-1.5 text-[14.5px] text-mute">
          We sent a 6-digit code to <b className="text-fg">{maskEmail(p.email)}</b>. Enter it to finish creating your account.
        </p>
        <div className="mt-6">
          {/* the "we sent a code" text is already shown above */}
          <Flash sp={{ err: sp.err, ok: sp.ok?.startsWith("We sent") ? undefined : sp.ok }} />
        </div>
        <form action={verifySignupAction} className="space-y-4 rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <input type="hidden" name="t" value={sp.t} />
          <label className="block">
            <span className="lbl">Registration code</span>
            <input
              className="inp h-14 text-center font-mono text-[26px] font-bold tracking-[0.5em]"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              required
              autoFocus
              placeholder="000000"
            />
          </label>
          <button className="btn btn-acc btn-lg w-full">Verify and create account</button>
          <p className="text-center text-[12.5px] text-mute">
            The code is valid for {CODE_MINUTES} minutes. Not in your inbox? Check the spam or promotions folder.
          </p>
        </form>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
          <form action={resendSignupCodeAction}>
            <input type="hidden" name="t" value={sp.t} />
            <ResendButton wait={secondsUntilResend(p)} />
          </form>
          <Link href="/register" className="text-mute hover:text-fg">
            Wrong email? Start again
          </Link>
        </div>
      </div>
    </div>
  );
}
