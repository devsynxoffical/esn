import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PRIVATE_DIR, MIME } from "@/lib/upload";
import { currentUser } from "@/lib/auth";
import { canSeeFile } from "@/lib/support";

/** Payment screenshots and support attachments: only admins and the member who owns the ticket. */
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  if (!/^[a-z0-9-]+\.(png|jpg|webp|gif|pdf)$/i.test(name)) return new Response("Not found", { status: 404 });
  const user = await currentUser();
  if (!(await canSeeFile(user, `/support/file/${name}`))) return new Response("Not found", { status: 404 });
  try {
    const data = await readFile(join(PRIVATE_DIR, name));
    const ext = name.split(".").pop()!.toLowerCase();
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
