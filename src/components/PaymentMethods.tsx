import { QrCode } from "lucide-react";
import type { Row } from "@/lib/db";
import CopyButton from "./CopyButton";

/** Company payment methods with account details and QR codes members can scan. */
export default function PaymentMethods({ methods, fallback }: { methods: Row[]; fallback?: string }) {
  if (!methods.length) {
    const lines = String(fallback || "")
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean);
    if (!lines.length) return null;
    return (
      <ul className="space-y-1.5 text-[13.5px]">
        {lines.map((a) => (
          <li key={a} className="rounded-lg border border-line bg-panel px-3 py-2 font-medium">
            {a}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {methods.map((m) => (
        <div key={m.id} className="flex flex-col rounded-xl border border-line bg-panel p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[15px] font-bold">{m.name}</div>
              {m.bank_name && <div className="text-[12.5px] text-mute">{m.bank_name}</div>}
            </div>
            {m.qr_url && <QrCode size={18} className="shrink-0 text-acc" />}
          </div>
          {m.qr_url && (
            <a href={m.qr_url} target="_blank" rel="noreferrer" className="mx-auto mt-3 block w-full max-w-[200px]" title="Open QR code full size">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.qr_url} alt={`${m.name} QR code`} className="aspect-square w-full rounded-lg border border-line bg-white object-contain p-2" />
              <span className="mt-1 block text-center text-[11.5px] text-mute">Scan with your {m.name} app to pay</span>
            </a>
          )}
          <dl className="mt-3 space-y-1 text-[13px]">
            {m.account_title && (
              <div className="flex justify-between gap-3">
                <dt className="text-mute">Account title</dt>
                <dd className="text-right font-medium">{m.account_title}</dd>
              </div>
            )}
            {m.account_number && (
              <div className="pt-1">
                <dt className="text-mute">Account number</dt>
                <dd className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-line bg-panel2 px-3 py-2">
                  <span className="num min-w-0 break-all text-[14px] font-semibold">{m.account_number}</span>
                  <CopyButton text={String(m.account_number).replace(/\s+/g, "")} />
                </dd>
              </div>
            )}
          </dl>
          {m.instructions && <p className="mt-2 text-[12.5px] text-mute">{m.instructions}</p>}
        </div>
      ))}
    </div>
  );
}
