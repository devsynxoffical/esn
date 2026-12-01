import { Globe, ArrowUpRight } from "lucide-react";
import type { Row } from "@/lib/db";
import { PLATFORMS } from "@/lib/social";

export function SocialIcon({ platform, size = 18 }: { platform: string; size?: number }) {
  const p = PLATFORMS[platform];
  if (!p?.path) return <Globe size={size} aria-hidden />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d={p.path} />
    </svg>
  );
}

/** Round icon buttons (footer, sidebar). Brand colour on hover. */
export function SocialRow({ links, size = "md" }: { links: Row[]; size?: "sm" | "md" }) {
  if (!links.length) return null;
  const box = size === "sm" ? "h-8 w-8" : "h-10 w-10";
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((l) => {
        const p = PLATFORMS[l.platform] ?? PLATFORMS.website;
        return (
          <a
            key={l.id}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            title={l.label || p.name}
            aria-label={l.label || p.name}
            className={`social-btn grid ${box} place-items-center rounded-full border border-line bg-panel text-mute transition hover:-translate-y-0.5 hover:text-white`}
            style={{ ["--brand" as string]: `#${p.hex}` }}
          >
            <SocialIcon platform={l.platform} size={size === "sm" ? 15 : 18} />
          </a>
        );
      })}
    </div>
  );
}

/** "Follow us" card for the member dashboard. */
export function FollowUs({ links, site, compact = false }: { links: Row[]; site: string; compact?: boolean }) {
  if (!links.length) return null;
  return (
    <section className="rounded-xl border border-line bg-panel p-5">
      <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Follow {site}</h2>
      <p className="mt-0.5 text-[13px] text-mute">Latest offers, training videos and payout news. Share our pages with your team.</p>
      <div className={`mt-4 grid gap-2.5 sm:grid-cols-2 ${compact ? "" : "xl:grid-cols-3"}`}>
        {links.map((l) => {
          const p = PLATFORMS[l.platform] ?? PLATFORMS.website;
          return (
            <a
              key={l.id}
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex min-w-0 items-center gap-3 rounded-xl border border-line bg-panel2 p-3 transition hover:border-acc/50"
            >
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white"
                style={{ background: ["000000", "FFFC00"].includes(p.hex) ? "#111827" : `#${p.hex}` }}
              >
                <SocialIcon platform={l.platform} size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-semibold">{p.name}</span>
                <span className="block truncate text-[12px] text-mute">{l.label || l.url.replace(/^https?:\/\/(www\.)?/, "")}</span>
              </span>
              <ArrowUpRight size={16} className="shrink-0 text-mute transition group-hover:text-acc" />
            </a>
          );
        })}
      </div>
    </section>
  );
}
