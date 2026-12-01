import {
  siFacebook,
  siInstagram,
  siTiktok,
  siYoutube,
  siWhatsapp,
  siX,
  siTelegram,
  siLinkedin,
  siThreads,
  siSnapchat,
  siPinterest,
  siDiscord,
} from "simple-icons";

/** Supported platforms. `path` is the brand icon (24x24, Simple Icons, CC0); `hex` the brand colour. */
export const PLATFORMS: Record<string, { name: string; path: string | null; hex: string; hint: string }> = {
  facebook: { name: "Facebook", path: siFacebook.path, hex: siFacebook.hex, hint: "facebook.com/yourpage" },
  instagram: { name: "Instagram", path: siInstagram.path, hex: siInstagram.hex, hint: "@yourhandle" },
  tiktok: { name: "TikTok", path: siTiktok.path, hex: siTiktok.hex, hint: "@yourhandle" },
  youtube: { name: "YouTube", path: siYoutube.path, hex: siYoutube.hex, hint: "@yourchannel" },
  whatsapp: { name: "WhatsApp", path: siWhatsapp.path, hex: siWhatsapp.hex, hint: "Channel / group link or 03001234567" },
  x: { name: "X (Twitter)", path: siX.path, hex: siX.hex, hint: "@yourhandle" },
  telegram: { name: "Telegram", path: siTelegram.path, hex: siTelegram.hex, hint: "@yourchannel" },
  linkedin: { name: "LinkedIn", path: siLinkedin.path, hex: siLinkedin.hex, hint: "linkedin.com/company/…" },
  threads: { name: "Threads", path: siThreads.path, hex: siThreads.hex, hint: "@yourhandle" },
  snapchat: { name: "Snapchat", path: siSnapchat.path, hex: siSnapchat.hex, hint: "@yourhandle" },
  pinterest: { name: "Pinterest", path: siPinterest.path, hex: siPinterest.hex, hint: "pinterest.com/…" },
  discord: { name: "Discord", path: siDiscord.path, hex: siDiscord.hex, hint: "discord.gg/…" },
  website: { name: "Website", path: null, hex: "64748B", hint: "https://…" },
};

const HANDLE_URL: Record<string, (h: string) => string> = {
  instagram: (h) => `https://www.instagram.com/${h}`,
  tiktok: (h) => `https://www.tiktok.com/@${h}`,
  youtube: (h) => `https://www.youtube.com/@${h}`,
  x: (h) => `https://x.com/${h}`,
  telegram: (h) => `https://t.me/${h}`,
  threads: (h) => `https://www.threads.net/@${h}`,
  snapchat: (h) => `https://www.snapchat.com/add/${h}`,
  facebook: (h) => `https://www.facebook.com/${h}`,
  pinterest: (h) => `https://www.pinterest.com/${h}`,
};

/** Turns what the admin typed (full link, @handle, or a WhatsApp number) into a safe https link, or null. */
export function normalizeSocialUrl(platform: string, raw: string): string | null {
  let v = raw.trim();
  if (!v) return null;
  if (platform === "whatsapp" && /^[+\d][\d\s-]{8,}$/.test(v)) {
    let d = v.replace(/\D/g, "");
    if (d.startsWith("0")) d = "92" + d.slice(1);
    return `https://wa.me/${d}`;
  }
  const handle = /^@?([A-Za-z0-9._-]{2,60})$/.exec(v);
  if (handle && HANDLE_URL[platform] && !v.includes(".com")) return HANDLE_URL[platform](handle[1]);
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}
