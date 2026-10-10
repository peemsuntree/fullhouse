import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { bookings, personPhotos, settings, users } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { builderData } from "@/server/domain/shortlists";
import { nightTimes } from "@/server/domain/nights";
import { getLang } from "@/lib/i18n/server";
import { addDays, bkkToday, businessNight, fmtNight, fmtTime, weekOf } from "@/lib/time";
import { followersShort, sub, toSatang } from "@/lib/money";
import { Notice } from "@/components/ui";
import { BuilderView, type BuilderProps, type DayCell } from "./builder-view";

const LIST_LABEL: Record<string, string> = { main: "Main", kol: "KOL", ff: "F&F", reserve: "Reserve" };
const BILLING: Record<string, [string, string]> = {
  prepaid_weekly: ["จ่ายล่วงหน้ารายสัปดาห์", "prepaid weekly"],
  after_week: ["หลังจบสัปดาห์", "after the week"],
  per_night: ["รายคืน", "per night"],
};

function listLabel(lists: string[]) {
  const order = ["main", "kol", "ff", "reserve"];
  const l = order.filter((x) => lists.includes(x)).map((x) => LIST_LABEL[x]);
  return l.length ? l.join(" · ") : "—";
}

function typeLine(kind: string, type: string | null, subtype: string | null, th: boolean) {
  if (kind === "F&F" && !type) return th ? "เพื่อนและครอบครัว" : "Friends & family";
  return [type, subtype].filter(Boolean).join(" · ") || "—";
}

/**
 * F5 — Shortlist builder. Shared by founders (/admin/shortlists/[id]) and PICs
 * (/pic/shortlists/[id]). Renders the whole screen body (no sidebar).
 */
export async function ShortlistBuilder({ venueNightId, basePath }: { venueNightId: string; basePath: string }) {
  const lang = await getLang(basePath.startsWith("/pic") ? "th" : "en");
  const th = lang === "th";
  const t = (a: string, b: string) => (th ? a : b);

  const data = await withAuth(async (tx, u) => {
    if (!/^[0-9a-f-]{36}$/i.test(venueNightId)) return { kind: "missing" as const };
    let d;
    try {
      d = await builderData(tx, venueNightId);
    } catch {
      return { kind: "missing" as const };
    }
    const v = d.venue;
    if (u.role === "pic" && v.picUserId !== u.id) return { kind: "notyours" as const, venue: v.name };

    const [s] = await tx.select({ low: settings.lowMarginPct }).from(settings).limit(1);
    const userIds = [v.picUserId, d.night.setBy, d.shortlist?.publishedBy].filter(Boolean) as string[];
    const us = userIds.length
      ? await tx
          .select({ id: users.id, name: users.name, role: users.role, venueRole: users.venueRole })
          .from(users)
          .where(inArray(users.id, userIds))
      : [];
    const userBy = new Map(us.map((x) => [x.id, x]));

    // day strip: this week + next week of the selected night
    const w = weekOf(d.night.night);
    const end = addDays(w.start, 13);
    const strip = await tx.execute<{
      id: string;
      night: string;
      open_slots: number | null;
      closed: boolean;
      status: string | null;
      used: number;
      items: number;
    }>(sql`
      select n.id, n.night::text as night, n.open_slots, n.closed, s.status::text as status,
        (select coalesce(sum(b.pax), 0)::int from bookings b
          where b.venue_night_id = n.id and b.status in ('requested','confirmed','attended','disputed')) as used,
        (select count(*)::int from shortlist_items i where i.shortlist_id = s.id and i.removed_at is null) as items
      from venue_nights n left join shortlists s on s.venue_night_id = n.id
      where n.venue_id = ${v.id} and n.night between ${w.start} and ${end}
      order by n.night`);

    // last send at this venue (hint for prices) + times here / rating (venue preview)
    const itemIds = d.items.map((x) => x.person.id);
    const lastSends = itemIds.length
      ? await tx
          .selectDistinctOn([bookings.personId], {
            personId: bookings.personId,
            night: bookings.night,
            venuePrice: bookings.venuePrice,
            netPay: bookings.netPay,
          })
          .from(bookings)
          .where(
            and(
              eq(bookings.venueId, v.id),
              inArray(bookings.personId, itemIds),
              inArray(bookings.status, ["attended", "confirmed", "requested"]),
            ),
          )
          .orderBy(bookings.personId, desc(bookings.night))
      : [];
    const lastBy = new Map(lastSends.map((x) => [x.personId, x]));
    const here = itemIds.length
      ? await tx
          .select({
            personId: bookings.personId,
            times: sql<number>`count(*) filter (where ${bookings.status} = 'attended' and ${bookings.venueId} = ${v.id})::int`,
            rating: sql<string | null>`round(avg(${bookings.venueRating})::numeric, 1)`,
          })
          .from(bookings)
          .where(inArray(bookings.personId, itemIds))
          .groupBy(bookings.personId)
      : [];
    const hereBy = new Map(here.map((x) => [x.personId, x]));
    const photos = itemIds.length
      ? await tx
          .select({ personId: personPhotos.personId, fileId: personPhotos.fileId })
          .from(personPhotos)
          .where(and(inArray(personPhotos.personId, itemIds), isNull(personPhotos.deletedAt)))
          .orderBy(asc(personPhotos.position), asc(personPhotos.createdAt))
      : [];
    const photosBy = new Map<string, string[]>();
    for (const p of photos) {
      const a = photosBy.get(p.personId) ?? [];
      if (a.length < 3) a.push(p.fileId);
      photosBy.set(p.personId, a);
    }
    return { kind: "ok" as const, d, low: Number(s?.low ?? 25), userBy, strip, lastBy, hereBy, photosBy };
  });

  if (data.kind === "missing") return <Notice tone="neutral">{t("ไม่พบคืนนี้", "That night doesn't exist.")}</Notice>;
  if (data.kind === "notyours")
    return (
      <Notice tone="warn">
        {t(`ร้าน ${data.venue} ไม่ได้อยู่ในความดูแลของคุณ`, `${data.venue} isn't assigned to you — only its PIC and founders can build this shortlist.`)}
      </Notice>
    );

  const { d, low, userBy, strip, lastBy, hereBy, photosBy } = data;
  const v = d.venue;
  const n = d.night;
  const times = nightTimes(n, v);
  const today = bkkToday();
  const tonight = businessNight();

  const setter = n.setBy ? userBy.get(n.setBy) : null;
  const setterLabel = setter
    ? setter.role === "venue"
      ? t(`ร้าน (${setter.venueRole === "owner" ? "เจ้าของ" : "ผู้จัดการ"})`, `venue ${setter.venueRole === "owner" ? "owner" : "manager"}`)
      : `${setter.name}${setter.role === "founder" ? t(" (Full House)", " · Full House") : ""}`
    : null;
  const slotsSub =
    n.closed
      ? t("ร้านปิดคืนนี้", "Venue closed this night")
      : n.openSlots === null
        ? t("ยังไม่ได้ตั้งสล็อต — ส่งลิสต์ไม่ได้", "Not set yet — no shortlist without slots")
        : setterLabel && n.setAt
          ? `${t("ตั้งโดย", "Set by")} ${setterLabel} · ${fmtNight(bkkToday(n.setAt), lang, { dow: false })} ${fmtTime(n.setAt)}`
          : t("จากรูปแบบรายสัปดาห์", "From the weekly pattern");

  const wk = d.budget.week;
  const [, wm1, wd1] = wk.start.split("-").map(Number);
  const [, wm2, wd2] = wk.end.split("-").map(Number);
  const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const weekLabel = wm1 === wm2 ? `${wd1}–${wd2} ${MON[wm2 - 1]}` : `${wd1} ${MON[wm1 - 1]} – ${wd2} ${MON[wm2 - 1]}`;

  const stripBy = new Map(strip.map((r) => [r.night, r]));
  const start = weekOf(n.night).start;
  const days: DayCell[] = Array.from({ length: 14 }, (_, i) => {
    const night = addDays(start, i);
    const r = stripBy.get(night);
    const label = fmtNight(night, "en").toUpperCase().split(" ").slice(0, 2).join(" ");
    const selected = r?.id === n.id;
    if (!r) return { night, label, slots: "—", state: t("ไม่เปิด", "Not open"), tone: "off" as const, href: null, selected: false };
    const past = night < tonight;
    const slots = r.closed || !r.open_slots ? "—" : night <= tonight && r.used ? `${r.used}/${r.open_slots}` : `${r.open_slots} ${t("สล็อต", "SLOTS")}`;
    let state: string;
    let tone: DayCell["tone"] = "on";
    if (r.closed || r.open_slots === 0) {
      state = t("ปิด", "Closed");
      tone = "off";
    } else if (night === tonight) state = r.used ? t("คืนนี้ · จองแล้ว", "Booked · tonight") : t("คืนนี้", "Tonight");
    else if (past) {
      state = t("ผ่านไปแล้ว", "Past");
      tone = "off";
    } else if (r.open_slots === null) {
      state = t("ยังไม่ตั้งสล็อต", "No slots set yet");
      tone = "muted";
    } else if (!r.status || (r.status === "draft" && !r.items)) state = t("ยังไม่เริ่ม", "Not started");
    else if (r.status === "draft") state = t("กำลังร่าง", "Drafting");
    else if (r.status === "published") state = t("ส่งแล้ว · ร้านกำลังเลือก", "Published · venue picking");
    else state = t(`ยืนยันแล้ว · ${r.used}/${r.open_slots}`, `Confirmed · ${r.used}/${r.open_slots}`);
    return { night, label, slots, state, tone, href: `${basePath}/${r.id}`, selected };
  });

  const pic = v.picUserId ? userBy.get(v.picUserId)?.name : null;
  const facts = [
    `${t("เช็คอิน", "Check-in")} ${times.checkIn} · ${t("เช็คเอาท์", "check-out")} ${times.checkOut}`,
    n.dressCode ? `${t("การแต่งกาย", "dress code")} ${n.dressCode}` : null,
    `PIC ${pic ?? "—"}`,
    `${t("เงื่อนไข", "terms")}: ${(BILLING[v.billingMode] ?? ["", v.billingMode])[th ? 0 : 1]} · ${v.termsDays} ${t("วัน", "days")}${v.withholdsWht ? t(", หัก ณ ที่จ่าย 3%", ", withholds 3%") : ""}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const props: BuilderProps = {
    lang,
    venueNightId: n.id,
    basePath,
    venueName: v.name,
    kicker: `${v.name}${v.area ? ` · ${v.area}` : ""}`.toUpperCase(),
    nightLabel: fmtNight(n.night, lang),
    facts,
    status: d.shortlist?.status ?? null,
    publishedAt: d.shortlist?.publishedAt ? fmtTime(d.shortlist.publishedAt) : null,
    publishedOn: d.shortlist?.publishedAt ? fmtNight(bkkToday(d.shortlist.publishedAt), lang, { dow: false }) : null,
    nightPast: n.night < today,
    tooFar: n.night > addDays(today, 31),
    lowMarginPct: low,
    days,
    slots: {
      open: n.closed ? 0 : n.openSlots,
      closed: n.closed,
      used: d.slots.used,
      confirmed: d.slots.confirmed,
      requested: d.slots.requested,
      sub: slotsSub,
    },
    budget: {
      label: weekLabel,
      budget: d.budget.budget,
      left: d.budget.left,
      booked: d.budget.booked,
    },
    suggestions: d.suggestions.map((c) => ({
      personId: c.personId,
      nickname: c.nickname,
      igHandle: c.igHandle,
      list: listLabel(c.lists),
      kind: c.kind,
      type: c.type,
      typeLine: typeLine(c.kind, c.type, c.subtype, th),
      followers: followersShort(c.followers),
      restDays: c.restDays,
      rating: c.rating,
      lastHere: c.lastHere ? fmtNight(c.lastHere, lang, { dow: false }) : null,
      venuePrice: c.venuePrice,
      netPay: c.netPay,
      priceSource: c.priceSource,
      photo: fileUrl(c.photoFileId),
    })),
    hidden: d.hidden.map((h) => ({
      personId: h.personId,
      nickname: h.nickname,
      reason: h.hidden!,
      why: h.hiddenWhy ?? "",
      photo: fileUrl(h.photoFileId),
    })),
    items: d.items.map((x) => {
      const last = lastBy.get(x.person.id);
      const hr = hereBy.get(x.person.id);
      return {
        id: x.item.id,
        personId: x.person.id,
        nickname: x.person.nickname,
        igHandle: x.person.igHandle,
        kind: x.kind,
        typeLine: typeLine(x.kind, x.person.type, x.person.subtype, th),
        followers: followersShort(x.person.followers),
        photo: fileUrl(x.photoFileId),
        venuePrice: x.item.venuePrice,
        netPay: x.item.netPay,
        priceSource: (x.item.priceSource ?? "none") as "rate" | "tier" | "manual" | "none",
        pax: x.item.pax,
        source: x.item.source,
        decision: x.item.decision,
        passReason: x.item.passReason,
        lastSend: last ? { night: fmtNight(last.night, lang, { dow: false }), venuePrice: last.venuePrice, netPay: last.netPay } : null,
        timesHere: hr?.times ?? 0,
        rating: hr?.rating ? Number(hr.rating) : null,
        previewPhotos: (photosBy.get(x.person.id) ?? []).map((f) => fileUrl(f, { watermark: true })!),
      };
    }),
    bookedThisWeek: toSatang(d.budget.booked) > 0,
    marginAvg: d.totals.avgMargin,
    budgetLeftRaw: d.budget.left === null ? null : sub(d.budget.left, "0"),
  };

  return <BuilderView {...props} />;
}
