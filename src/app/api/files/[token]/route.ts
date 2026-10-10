import sharp from "sharp";
import { readStoredFile, verifyFileToken } from "@/server/files";

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const v = verifyFileToken(token);
  if (!v) return new Response("Link expired", { status: 403 });
  const f = await readStoredFile(v.fileId);
  if (!f) return new Response("Not found", { status: 404 });

  let body: Buffer = f.body;
  let mime = f.row.mime;
  if (v.watermark && mime.startsWith("image/")) {
    const img = sharp(f.body).rotate();
    const meta = await img.metadata();
    const w = meta.width ?? 800;
    const h = meta.height ?? 1000;
    const fs = Math.round(Math.max(w, h) / 22);
    const svg = Buffer.from(
      `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
        <g fill="rgba(255,255,255,0.32)" font-family="Anton, Impact, sans-serif" font-size="${fs}" font-weight="700">
          <text x="${w - fs * 0.6}" y="${h - fs * 0.7}" text-anchor="end">FULL HOUSE</text>
          <text x="${w / 2}" y="${h / 2}" text-anchor="middle" transform="rotate(-28 ${w / 2} ${h / 2})" fill="rgba(255,255,255,0.14)" font-size="${fs * 1.6}">FULL HOUSE</text>
        </g></svg>`,
    );
    body = await img.composite([{ input: svg, top: 0, left: 0 }]).jpeg({ quality: 82 }).toBuffer();
    mime = "image/jpeg";
  }
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": mime,
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
      "content-disposition": "inline",
    },
  });
}
