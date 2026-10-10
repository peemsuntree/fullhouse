import Link from "next/link";
import { and, eq, inArray, sql } from "drizzle-orm";
import { nightApplications } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { Badge, Display, Empty, Label, type Tone } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { addDays, businessNight, fmtNight, hm } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { cn } from "@/lib/cn";
import { myVenues, scopeAll } from "../_lib/scope";
import { shortlistStates, slotsUsedMap, venueNightsBetween } from "../_lib/data";

export const metadata = { title: "Shortlists" };

/** My venue nights for the next 4 weeks with slots + shortlist status → builder (F5). */
export default async function PicShortlists() {
  const { t, lang } = await getT("th");
  const from = businessNight();
  const to = addDays(from, 28);
  const data = await withAuth(async (tx, u) => {
    const vs = await myVenues(tx, u, await scopeAll(u));
    const nights = await venueNightsBetween(tx, vs.map((v) => v.id), from, to);
    const ids = nights.map((n) => n.id);
    const sl = await shortlistStates(tx, ids);
    const used = await slotsUsedMap(tx, ids);
    const apps = ids.length
      ? await tx
          .select({ id: nightApplications.venueNightId, c: sql<number>`count(*)::int` })
          .from(nightApplications)
          .where(and(inArray(nightApplications.venueNightId, ids), eq(nightApplications.status, "pending")))
          .groupBy(nightApplications.venueNightId)
      : [];
    return { vs, nights, sl, used, apps };
  });
  const vBy = new Map(data.vs.map((v) => [v.id, v]));
  const rows = data.nights.map((n) => {
    const v = vBy.get(n.venueId)!;
    const s = data.sl.get(n.id);
    const u = data.used.get(n.id);
    const a = data.apps.find((x) => x.id === n.id)?.c ?? 0;
    let tone: Tone = "neutral";
    let label = t("ยังไม่เริ่ม", "Not started");
    if (n.openSlots === null) {
      tone = "warnSoft";
      label = t("ร้านยังไม่ตั้งช่องว่าง", "No slots set");
    } else if (s?.status === "draft" && s.items > 0) {
      tone = "brandSoft";
      label = t(`ร่าง · ${s.items} คน`, `Draft · ${s.items}`);
    } else if (s?.status === "published") {
      tone = "outline";
      label = t(`เผยแพร่แล้ว · ร้านเลือก ${s.picked}/${s.items}`, `Published · picked ${s.picked}/${s.items}`);
    } else if (s?.status === "confirmed") {
      tone = "okSoft";
      label = t(`ร้านยืนยันแล้ว · ${s.picked} คน`, `Venue confirmed · ${s.picked}`);
    }
    return { n, v, label, tone, booked: u?.confirmed ?? 0, requested: u?.requested ?? 0, apps: a };
  });
  const cols = "140px minmax(0,1fr) 110px 130px minmax(0,1.3fr) 110px 24px";
  return (
    <Page>
      <div>
        <Label>{t("ร้านของคุณ · 4 สัปดาห์ข้างหน้า", "Your venues · next 4 weeks")}</Label>
        <Display as="h1" className="text-[48px] lg:text-[56px]">
          SHORTLISTS
        </Display>
      </div>
      {rows.length === 0 ? (
        <Empty title={t("ยังไม่มีคืนที่ร้านเปิด", "No open nights yet")}>
          {t("ร้านต้องตั้งช่องว่างก่อน (V10) ถึงจะทำ shortlist ได้", "The venue sets its open slots first (V10), then you can build a shortlist.")}
        </Empty>
      ) : (
        <>
          <div className="hidden border border-line bg-white lg:block">
            <div className="label grid gap-3 border-b border-line px-[18px] py-2.5" style={{ gridTemplateColumns: cols, fontSize: 10.5 }}>
              <span>{t("คืน", "NIGHT")}</span>
              <span>{t("ร้าน", "VENUE")}</span>
              <span>SLOTS</span>
              <span>{t("จองแล้ว · รอ", "BOOKED · WAITING")}</span>
              <span>SHORTLIST</span>
              <span>{t("ใบสมัคร", "APPLIED")}</span>
              <span />
            </div>
            {rows.map((r) => (
              <Link
                key={r.n.id}
                href={`/pic/shortlists/${r.n.id}`}
                className="grid items-center gap-3 border-b border-hair px-[18px] py-3 text-[14px] last:border-b-0 hover:bg-paper"
                style={{ gridTemplateColumns: cols }}
              >
                <span className="font-mono text-[12px] font-semibold">{fmtNight(r.n.night, lang)}</span>
                <span className="flex min-w-0 flex-col">
                  <span className="display truncate text-[20px]">{r.v.name}</span>
                  <span className="font-mono text-[11px] text-muted">
                    {hm(r.n.checkIn ?? r.v.defaultCheckIn)} – {hm(r.n.checkOut ?? r.v.defaultCheckOut)}
                  </span>
                </span>
                <span className="font-mono text-[13px] font-semibold">{r.n.openSlots ?? "—"}</span>
                <span className="font-mono text-[12px] text-muted">
                  {r.booked} · {r.requested}
                </span>
                <span>
                  <Badge tone={r.tone}>{r.label}</Badge>
                </span>
                <span className={cn("font-mono text-[12px] font-semibold", r.apps ? "text-brand" : "text-faint")}>{r.apps || "—"}</span>
                <span className="text-brand">→</span>
              </Link>
            ))}
          </div>
          <div className="flex flex-col border border-line bg-white lg:hidden">
            {rows.map((r) => (
              <Link key={r.n.id} href={`/pic/shortlists/${r.n.id}`} className="flex items-center justify-between gap-3 border-b border-hair px-3.5 py-3 last:border-b-0">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-mono text-[11px] font-semibold text-muted">
                    {fmtNight(r.n.night, lang)} · {r.n.openSlots ?? "—"} SLOTS
                    {r.apps ? <span className="text-brand"> · {t(`สมัคร ${r.apps}`, `${r.apps} applied`)}</span> : null}
                  </span>
                  <span className="display truncate text-[22px]">{r.v.name}</span>
                  <Badge tone={r.tone} className="self-start">
                    {r.label}
                  </Badge>
                </div>
                <span className="display text-[22px] text-brand">→</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}
