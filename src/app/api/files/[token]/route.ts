import path from "node:path";
import sharp from "sharp";
import { readStoredFile, verifyFileToken } from "@/server/files";

const LOGO = path.join(process.cwd(), "public/brand/fh-logo-600.png");
const logoCache = new Map<number, Buffer>();

/** The Full House logo as a white, semi-transparent mark `width` px wide. */
async function whiteLogo(width: number): Promise<Buffer> {
  const hit = logoCache.get(width);
  if (hit) return hit;
  const shape = await sharp(LOGO).resize({ width }).png().toBuffer();
  const { height = 0 } = await sharp(shape).metadata();
  const mark = await sharp({ create: { width, height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
    .composite([
      { input: shape, blend: "dest-in" },
      // 60% opacity
      { input: Buffer.from([255, 255, 255, 153]), raw: { width: 1, height: 1, channels: 4 }, tile: true, blend: "dest-in" },
    ])
    .png()
    .toBuffer();
  logoCache.set(width, mark);
  return mark;
}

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
        <text x="${w / 2}" y="${h / 2}" text-anchor="middle" transform="rotate(-28 ${w / 2} ${h / 2})" fill="rgba(255,255,255,0.14)"
          font-family="Anton, Impact, sans-serif" font-size="${fs * 1.6}" font-weight="700">FULL HOUSE</text></svg>`,
    );
    // logo bottom-right, ~22% of the photo width
    const lw = Math.max(48, Math.round(w * 0.22));
    const logo = await whiteLogo(lw);
    const { height: lh = 0 } = await sharp(logo).metadata();
    const pad = Math.round(w * 0.04);
    body = await img
      .composite([
        { input: svg, top: 0, left: 0 },
        { input: logo, left: Math.max(0, w - lw - pad), top: Math.max(0, h - lh - pad) },
      ])
      .jpeg({ quality: 82 })
      .toBuffer();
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
