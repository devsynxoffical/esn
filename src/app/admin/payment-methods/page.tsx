import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { Card, PageHead, Flash, Check, Empty, Badge } from "@/components/ui";
import PaymentMethods from "@/components/PaymentMethods";
import { savePaymentMethodAction, deletePaymentMethodAction } from "@/app/actions/admin";

export const metadata = { title: "Payment methods" };

function MethodForm({ m }: { m?: Row }) {
  return (
    <form action={savePaymentMethodAction} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={m?.id ?? 0} />
      <label className="block">
        <span className="lbl">Method name</span>
        <input className="inp" name="name" required defaultValue={m?.name ?? ""} placeholder="JazzCash, EasyPaisa, Meezan Bank…" />
      </label>
      <label className="block">
        <span className="lbl">Bank / wallet (optional)</span>
        <input className="inp" name="bank_name" defaultValue={m?.bank_name ?? ""} placeholder="e.g. Meezan Bank" />
      </label>
      <label className="block">
        <span className="lbl">Account title</span>
        <input className="inp" name="account_title" defaultValue={m?.account_title ?? ""} placeholder="Elite Sales Network" />
      </label>
      <label className="block">
        <span className="lbl">Account number / mobile / IBAN</span>
        <input className="inp" name="account_number" defaultValue={m?.account_number ?? ""} placeholder="0300 0000000 or PK00…" />
      </label>
      <label className="block">
        <span className="lbl">QR code image (upload)</span>
        <input className="inp" type="file" name="qr" accept="image/*" />
        <span className="mt-1 block text-[12px] text-mute">Download the QR from your JazzCash / EasyPaisa / bank app and upload it here.</span>
      </label>
      <label className="block">
        <span className="lbl">…or QR image link</span>
        <input className="inp" name="qr_url" defaultValue={m?.qr_url ?? ""} placeholder="https://… (leave empty for no QR)" />
      </label>
      <label className="block sm:col-span-2">
        <span className="lbl">Instructions (optional)</span>
        <input
          className="inp"
          name="instructions"
          maxLength={480}
          defaultValue={m?.instructions ?? ""}
          placeholder="e.g. Write your Member ID in the payment note"
        />
      </label>
      <label className="block">
        <span className="lbl">Order</span>
        <input className="inp" name="sort" type="number" defaultValue={m?.sort ?? 0} />
      </label>
      <div className="flex items-end gap-4">
        <div className="flex-1">
          <Check name="active" label="Show to members" defaultChecked={m ? m.active : true} />
        </div>
        {m?.qr_url && (
          <label className="flex items-center gap-2 text-[13px] text-mute">
            <input type="checkbox" name="remove_qr" className="accent-acc" /> Remove QR
          </label>
        )}
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn btn-acc">{m ? "Save method" : "Add payment method"}</button>
        {m && (
          <Link href="/admin/payment-methods" className="btn btn-ghost">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}

export default async function PaymentMethodsAdmin({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string; edit?: string }>;
}) {
  const sp = await searchParams;
  await requireAdmin();
  const rows = await q("SELECT * FROM payment_methods ORDER BY sort, id");
  const editing = rows.find((r) => String(r.id) === sp.edit);
  const active = rows.filter((r) => r.active);
  return (
    <>
      <PageHead
        title="Payment Methods"
        sub="Company accounts members pay into (password reset fee, package payments). Add a QR code so members can scan and pay."
      />
      <Flash sp={sp} />
      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <div className="min-w-0 space-y-4">
          <Card title={editing ? `Edit: ${editing.name}` : "Add payment method"}>
            <MethodForm key={editing?.id ?? "new"} m={editing} />
          </Card>
          <Card title="All methods">
            {rows.length ? (
              <ul className="divide-y divide-line">
                {rows.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                    {m.qr_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.qr_url} alt="" className="h-12 w-12 shrink-0 rounded-md border border-line bg-white object-contain p-0.5" />
                    ) : (
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-md border border-dashed border-line text-[10px] text-mute">
                        No QR
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">
                        {m.name} {!m.active && <Badge tone="mute">hidden</Badge>}
                      </div>
                      <div className="truncate text-[12.5px] text-mute">
                        {[m.account_title, m.account_number, m.bank_name].filter(Boolean).join(" · ") || "No account details"}
                      </div>
                    </div>
                    <Link href={`/admin/payment-methods?edit=${m.id}`} className="btn btn-ghost btn-sm">
                      Edit
                    </Link>
                    <form action={deletePaymentMethodAction}>
                      <input type="hidden" name="id" value={m.id} />
                      <button className="btn btn-bad btn-sm">Delete</button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No payment methods yet. Add JazzCash, EasyPaisa or your bank above.</Empty>
            )}
          </Card>
        </div>
        <Card title="What members see">
          {active.length ? (
            <PaymentMethods methods={active} />
          ) : (
            <Empty>Nothing to show yet. Members see the fallback text from Master Settings until you add a method.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
