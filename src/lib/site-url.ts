import "server-only";
import { headers } from "next/headers";

/** Public base URL of the site (for links and images in emails). APP_URL wins; otherwise the current request's host. */
export async function siteUrl(): Promise<string> {
  const env = process.env.APP_URL?.replace(/\/+$/, "");
  if (env) return env;
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    if (host) {
      const proto = (h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https")).split(",")[0].trim();
      return `${proto}://${host}`;
    }
  } catch {
    // not inside a request
  }
  return "";
}
