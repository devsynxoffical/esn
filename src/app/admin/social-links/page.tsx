import Link from "next/link";
import { ArrowUp, ArrowDown } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { q, type Row } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { Card, PageHead, Flash, Check, Empty, Badge } from "@/components/ui";
import { SocialIcon, SocialRow, FollowUs } from "@/components/Social";
import { PLATFORMS } from "@/lib/social";
import { saveSocialLinkAction, deleteSocialLinkAction, moveSocialLinkAction } from "@/app/actions/admin";

export const metadata = { title: "Social links" };

function LinkForm({ l }: { l?: Row }) {
  return (
    <form action={saveSocialLinkAction} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={l?.id ?? 0} />
      <label className="block">
        <span className="lbl">Platform</span>
        <select className="inp" name="platform" defaultValue={l?.platform ?? "instagram"}>
          {Object.entries(PLATFORMS).map(([k, p]) => (
            <option key={k} value={k}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="lbl">Link, @handle or WhatsApp number</span>
        <input className="inp" name="url" required defaultValue={l?.url ?? ""} placeholder="@esn.pakistan or https://…" />
      </label>
      <label className="block sm:col-span-2">
        <span className="lbl">
          Label <span className="text-mute/70">(optional, shown to members)</span>
        </span>
        <input className="inp" name="label" maxLength={110} defaultValue={l?.label ?? ""} placeholder="e.g. Join our WhatsApp channel for payout news" />
      </label>
      <div className="flex items-center sm:col-span-2">
        <div className="w-56">
          <Check name="active" label="Show on the website" defaultChecked={l ? l.active : true} />
        </div>
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn btn-acc">{l ? "Save link" : "Add link"}</button>
        {l && (
          <Link href="/admin/social-links" className="btn btn-ghost">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}

export default async function SocialLinksAdmin({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string; edit?: string }>;
}) {
  const sp = await searchParams;
  await requireAdmin();
  const s = await getSettings();
  const rows = await q("SELECT * FROM social_links ORDER BY sort, id");
  const editing = rows.find((r) => String(r.id) === sp.edit);
  const active = rows.filter((r) => r.active);
  return (
    <>
      <PageHead
        title="Social Links"
        sub="Your social pages. They show in the website footer, the member sidebar and the member dashboard. Changes show immediately."
      />
      <Flash sp={sp} />
      <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <div className="min-w-0 space-y-4">
          <Card title={editing ? `Edit: ${PLATFORMS[editing.platform]?.name ?? editing.platform}` : "Add a social link"}>
            <LinkForm key={editing?.id ?? "new"} l={editing} />
            <p className="mt-3 text-[12.5px] text-mute">
              Tip: for Instagram, TikTok, YouTube, X, Telegram and Threads you can type just the @handle. For WhatsApp, paste
              your channel or group invite link, or a number (opens a chat).
            </p>
          </Card>
          <Card title="Your links">
            {rows.length ? (
              <ul className="divide-y divide-line">
                {rows.map((l, i) => {
                  const p = PLATFORMS[l.platform] ?? PLATFORMS.website;
                  return (
                    <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                      <span
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white"
                        style={{ background: ["000000", "FFFC00"].includes(p.hex) ? "#111827" : `#${p.hex}` }}
                      >
                        <SocialIcon platform={l.platform} size={19} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">
                          {p.name} {!l.active && <Badge tone="mute">hidden</Badge>}
                        </div>
                        <a href={l.url} target="_blank" rel="noopener noreferrer" className="block truncate text-[12.5px] text-acc hover:underline">
                          {l.url}
                        </a>
                      </div>
                      <div className="flex items-center gap-1">
                        <form action={moveSocialLinkAction}>
                          <input type="hidden" name="id" value={l.id} />
                          <button name="dir" value="up" disabled={i === 0} className="btn btn-ghost btn-sm px-2" aria-label="Move up">
                            <ArrowUp size={14} />
                          </button>
                        </form>
                        <form action={moveSocialLinkAction}>
                          <input type="hidden" name="id" value={l.id} />
                          <button name="dir" value="down" disabled={i === rows.length - 1} className="btn btn-ghost btn-sm px-2" aria-label="Move down">
                            <ArrowDown size={14} />
                          </button>
                        </form>
                        <Link href={`/admin/social-links?edit=${l.id}`} className="btn btn-ghost btn-sm">
                          Edit
                        </Link>
                        <form action={deleteSocialLinkAction}>
                          <input type="hidden" name="id" value={l.id} />
                          <button className="btn btn-bad btn-sm">Delete</button>
                        </form>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>No social links yet. Add Instagram, Facebook, TikTok or your WhatsApp channel above.</Empty>
            )}
          </Card>
        </div>
        <Card title="Preview">
          {active.length ? (
            <div className="space-y-6">
              <div>
                <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-mute">Website footer & member sidebar</div>
                <SocialRow links={active} />
              </div>
              <div>
                <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-mute">Member dashboard</div>
                <FollowUs links={active} site={s.site_short} compact />
              </div>
            </div>
          ) : (
            <Empty>Add a link to see how it looks.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
