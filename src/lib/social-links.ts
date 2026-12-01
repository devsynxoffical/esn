import { q, type Row } from "./db";

/** Active social links for the footer and member area, in display order. */
export async function activeSocialLinks(): Promise<Row[]> {
  return q("SELECT id, platform, url, label FROM social_links WHERE active ORDER BY sort, id");
}
