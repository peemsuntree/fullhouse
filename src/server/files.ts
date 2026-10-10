import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { files } from "@/db/schema";
import { withSystem } from "@/db";
import { hmac, randomToken, safeEqual } from "./crypto";

/**
 * Private file storage. Files live outside /public and are served only through
 * short-lived signed links: /api/files/<fileId>.<exp>.<w>.<sig>
 * Venue views pass { watermark: true } → a light Full House mark is burned in.
 *
 * Authorization model: only hand a signed link to someone who could read the
 * row that references the file (you loaded it under withAuth / RLS).
 */
const ROOT = path.resolve(process.cwd(), process.env.STORAGE_DIR || "./storage");

export type FileKind =
  | "person_photo"
  | "ig_screenshot"
  | "id_copy"
  | "bank_book"
  | "slip"
  | "receipt"
  | "wht_cert"
  | "content"
  | "guest_photo"
  | "doc";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];

/** Save an uploaded File (from FormData). Returns the new file id. */
export async function saveUpload(
  file: File,
  opts: { kind: FileKind; uploadedBy: string | null; personId?: string | null; venueId?: string | null },
): Promise<string> {
  if (!file || file.size === 0) throw new Error("Empty file");
  if (file.size > MAX_BYTES) throw new Error("File is larger than 10 MB");
  if (!ALLOWED.includes(file.type)) throw new Error("Only images or PDF");
  const buf = Buffer.from(await file.arrayBuffer());
  const ext = file.type === "application/pdf" ? "pdf" : (file.type.split("/")[1] ?? "bin");
  const key = `${opts.kind}/${new Date().toISOString().slice(0, 7)}/${randomToken(16)}.${ext}`;
  await mkdir(path.dirname(path.join(ROOT, key)), { recursive: true });
  await writeFile(path.join(ROOT, key), buf);
  const [row] = await withSystem({ userId: opts.uploadedBy }, (tx) =>
    tx
      .insert(files)
      .values({
        storageKey: key,
        mime: file.type,
        size: file.size,
        originalName: file.name?.slice(0, 200) || null,
        kind: opts.kind,
        personId: opts.personId ?? null,
        venueId: opts.venueId ?? null,
        uploadedBy: opts.uploadedBy,
      })
      .returning({ id: files.id }),
  );
  return row.id;
}

/** Save raw bytes (seed data, generated files). */
export async function saveBytes(
  buf: Buffer,
  mime: string,
  opts: { kind: FileKind; uploadedBy?: string | null; personId?: string | null; name?: string },
): Promise<string> {
  const ext = mime === "application/pdf" ? "pdf" : (mime.split("/")[1] ?? "bin");
  const key = `${opts.kind}/${new Date().toISOString().slice(0, 7)}/${randomToken(16)}.${ext}`;
  await mkdir(path.dirname(path.join(ROOT, key)), { recursive: true });
  await writeFile(path.join(ROOT, key), buf);
  const [row] = await withSystem({ userId: opts.uploadedBy ?? null }, (tx) =>
    tx
      .insert(files)
      .values({ storageKey: key, mime, size: buf.length, kind: opts.kind, personId: opts.personId ?? null, originalName: opts.name ?? null })
      .returning({ id: files.id }),
  );
  return row.id;
}

/** Signed link valid for `ttlSec` (default 10 min). */
export function fileUrl(fileId: string | null | undefined, opts: { watermark?: boolean; ttlSec?: number } = {}): string | null {
  if (!fileId) return null;
  const exp = Math.floor(Date.now() / 1000) + (opts.ttlSec ?? 600);
  // round expiry to the minute so the same page renders the same URL (cache-friendly)
  const e = Math.ceil(exp / 60) * 60;
  const w = opts.watermark ? 1 : 0;
  const payload = `${fileId}.${e}.${w}`;
  return `/api/files/${payload}.${hmac(payload)}`;
}

export function verifyFileToken(token: string): { fileId: string; watermark: boolean } | null {
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [fileId, exp, w, sig] = parts;
  if (!safeEqual(sig, hmac(`${fileId}.${exp}.${w}`))) return null;
  if (Number(exp) < Math.floor(Date.now() / 1000)) return null;
  return { fileId, watermark: w === "1" };
}

export async function readStoredFile(fileId: string) {
  const [row] = await withSystem({ userId: null }, (tx) => tx.select().from(files).where(eq(files.id, fileId)).limit(1));
  if (!row || row.deletedAt) return null;
  const body = await readFile(path.join(ROOT, row.storageKey));
  return { row, body };
}
