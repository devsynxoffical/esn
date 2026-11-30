import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { fail } from "./db";

// turbopackIgnore keeps the build from bundling the whole project folder because of this runtime path
export const UPLOAD_DIR = process.env.UPLOAD_DIR || join(/* turbopackIgnore: true */ process.cwd(), "uploads");

const TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "video/mp4": "mp4",
};

/** Folder for private files (payment screenshots, support attachments). Served only to admins and the owner. */
export const PRIVATE_DIR = join(UPLOAD_DIR, "private");

/**
 * Save an uploaded file and return its URL, or null when no file was sent.
 * Public files: /uploads/xxx.ext. Private files: /support/file/xxx.ext (access checked on every request).
 */
export async function saveUpload(
  file: FormDataEntryValue | null,
  allow: ("image" | "pdf" | "video")[],
  opts: { private?: boolean } = {},
): Promise<string | null> {
  if (!file || typeof file === "string" || file.size === 0) return null;
  const ext = TYPES[file.type];
  const kind = file.type.startsWith("image/") ? "image" : file.type === "application/pdf" ? "pdf" : "video";
  if (!ext || !allow.includes(kind)) fail(`File type not allowed. Allowed: ${allow.join(", ")}.`);
  const max = kind === "video" ? 45 : kind === "pdf" ? 25 : 5;
  if (file.size > max * 1024 * 1024) fail(`File too large (max ${max} MB).`);
  const name = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${ext}`;
  const dir = opts.private ? PRIVATE_DIR : UPLOAD_DIR;
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name), Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    console.error("upload failed", e);
    fail("File upload is not available on this hosting. Paste a link (URL) to the image / PDF / video instead.");
  }
  return opts.private ? `/support/file/${name}` : `/uploads/${name}`;
}

export const MIME: Record<string, string> = Object.fromEntries(Object.entries(TYPES).map(([m, e]) => [e, m]));
