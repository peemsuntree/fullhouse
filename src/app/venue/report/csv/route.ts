import { withAuth } from "@/server/auth";
import { fmtTime } from "@/lib/time";
import { requireVenueManager } from "../../_lib/data";
import { pickWeek, weeklyReport } from "../data";

/** V8 CSV — one row per attended guest in the week (venue's own prices only). */
export async function GET(req: Request) {
  const u = await requireVenueManager();
  const w = new URL(req.url).searchParams.get("w") ?? undefined;
  const { start, end } = pickWeek(w);
  const r = await withAuth((tx) => weeklyReport(tx, u.venueId, start, end));
  const head = ["night", "nickname", "kind", "type", "followers", "pax", "arrival", "exit", "late", "left_early", "venue_price", "your_rating", "content_links"];
  const lines = [head.join(",")];
  for (const b of r.att) {
    const c = r.cards.get(b.personId);
    const links = r.posts.filter((p) => p.bookingId === b.id).map((p) => p.url);
    lines.push(
      [
        b.night,
        c?.nickname ?? "",
        c?.kind ?? "",
        [c?.type, c?.subtype].filter(Boolean).join(" / "),
        c?.followers ?? "",
        b.pax,
        b.arrivalAt ? fmtTime(b.arrivalAt) : "",
        b.exitAt ? fmtTime(b.exitAt) : "",
        b.late ? "yes" : "",
        b.leftEarly ? "yes" : "",
        b.venuePrice ?? "",
        b.venueRating ?? "",
        links.join(" "),
      ]
        .map(cell)
        .join(","),
    );
  }
  return new Response("﻿" + lines.join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="full-house-report-${start}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}

function cell(v: unknown) {
  let s = String(v ?? "");
  // neutralise spreadsheet formulas
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
