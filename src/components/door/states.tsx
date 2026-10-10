/**
 * H3 · Before opening and H4 · End of night. Server components (no hooks);
 * buttons use bound server actions through the UI kit's ActionButton.
 */
import Link from "next/link";
import { ActionButton } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { fmtNight, type Lang } from "@/lib/time";
import type { T } from "@/lib/i18n/server";
import { doorCheckOut } from "@/server/actions/door";
import { KindTag, reasonLabel } from "./bits";
import type { DoorGuest, DoorNight } from "./types";

export function DoorChipHeader({ venueName, userName }: { venueName: string; userName: string }) {
  return (
    <div className="flex items-center justify-between lg:hidden">
      <span className="bg-ink px-2 py-1 font-mono text-[11px] font-semibold text-white">{venueName.toUpperCase()} · DOOR</span>
      <span className="font-mono text-[11px] font-medium text-muted">{userName.toUpperCase()}</span>
    </div>
  );
}

/* ───────────── H3 · before opening ───────────── */

export function BeforeOpening({
  night,
  guests,
  hasNight,
  next,
  opensLabel,
  t,
  lang,
}: {
  night: DoorNight;
  guests: DoorGuest[];
  hasNight: boolean;
  next: { night: string; confirmed: number | null } | null;
  opensLabel: string;
  t: T;
  lang: Lang;
}) {
  const n = guests.length;
  const tonight = `${t("คืนนี้", "TONIGHT")} · ${fmtNight(night.night, lang).toUpperCase()}`;
  return (
    <div className="flex flex-col gap-3.5 lg:max-w-[720px]">
      <div className="flex flex-col gap-2 border border-line bg-white p-4 lg:p-6">
        <div className="label" style={{ fontSize: 11 }}>
          {tonight}
        </div>
        {hasNight && n > 0 ? (
          <>
            <div className="display text-[56px] leading-[1.02]">
              {n} {n === 1 ? t("แขก", "GUEST") : t("แขก", "GUESTS")}
              <br />
              {t("ยืนยันแล้ว", "CONFIRMED")}
            </div>
            <div className="text-[14px] leading-snug text-muted">
              {t(
                `เช็คอินเปิด ${opensLabel} หนึ่งชั่วโมงก่อน ${night.checkIn} · รายชื่ออาจเปลี่ยนได้จนถึงตอนนั้น`,
                `Check-in opens at ${opensLabel}, one hour before ${night.checkIn}. The list may still change until then.`,
              )}
            </div>
          </>
        ) : (
          <>
            <div className="display text-[56px] leading-[1.02]">
              {t("ยังไม่มี", "NO GUESTS")}
              <br />
              {t("แขกคืนนี้", "TONIGHT")}
            </div>
            <div className="text-[14px] leading-snug text-muted">
              {hasNight
                ? t("ยังไม่มีแขกที่ยืนยันแล้ว · ชื่อจะขึ้นที่นี่เมื่อ PIC ยืนยัน", "No confirmed guests yet. Names show here once your PIC confirms them.")
                : t("คืนนี้ไม่ได้เปิดรับแขก Full House", "No Full House guests are booked for tonight.")}
            </div>
          </>
        )}
      </div>

      {n > 0 && (
        <div className="border border-line bg-white">
          {guests.map((g) => (
            <div key={g.id} className="flex items-center justify-between gap-3 border-b border-hair px-4 py-3 last:border-b-0">
              <div className="flex min-w-0 items-center gap-2">
                <span className="display truncate text-[20px] leading-none">{g.nickname}</span>
                {g.ig && <span className="truncate font-mono text-[12px] text-muted">@{g.ig}</span>}
              </div>
              <span className="shrink-0 font-mono text-[11px] font-semibold text-muted">
                {g.kind} · PAX {g.pax}
              </span>
            </div>
          ))}
        </div>
      )}

      {next && (
        <div className="flex flex-col gap-1 border-[1.5px] border-dashed border-edge p-4">
          <div className="label" style={{ fontSize: 11 }}>
            {fmtNight(next.night, lang).toUpperCase()}
          </div>
          <div className="text-[14px] leading-snug text-muted">
            {next.confirmed
              ? t(`ยืนยันแล้ว ${next.confirmed} คน · อาจมีเพิ่มอีกระหว่างยืนยัน`, `${next.confirmed} confirmed so far — more picks are still being confirmed.`)
              : t("กำลังยืนยัน picks · คุณจะเห็นชื่อเมื่อยืนยันแล้ว", "Picks still being confirmed. You'll see names once they're confirmed.")}
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────── H4 · end of night ───────────── */

function timeLine(g: DoorGuest, t: T, lang: Lang) {
  const inPart = g.inAt ? `${g.inAt}${g.late ? ` ${t("สาย", "late")}` : ""}` : "";
  if (g.state === "inside") return `${inPart} → ${t("ยังอยู่ข้างใน", "still inside")}`;
  if (g.state === "out") return `${inPart} → ${g.outAt ?? "—"}${g.early ? ` ${t("ออกก่อน", "early")}` : ""}`;
  if (g.state === "no_show") return t("ไม่มา", "no-show");
  if (g.state === "no_entry") return `${t("ไม่ให้เข้า", "no entry")}${g.noEntryReason ? ` · ${reasonLabel(g.noEntryReason, lang)}` : ""}`;
  return t("ยังไม่ได้บันทึก", "not marked");
}

function closedBadge(g: DoorGuest, t: T) {
  if (g.state === "out") return { cls: "bg-ok-soft text-ok-ink", text: t("มาแล้ว", "ATTENDED") };
  if (g.state === "inside") return { cls: "bg-warn-soft text-warn-ink", text: t("ข้างใน", "INSIDE") };
  if (g.state === "no_show") return { cls: "bg-brand-soft text-brand", text: "NO-SHOW" };
  if (g.state === "no_entry") return { cls: "bg-brand text-white", text: "NO ENTRY" };
  return { cls: "bg-chip text-muted", text: t("รอ", "WAITING") };
}

export function NightClosed({
  night,
  guests,
  lockLabel,
  t,
  lang,
}: {
  night: DoorNight;
  guests: DoorGuest[];
  lockLabel: string;
  t: T;
  lang: Lang;
}) {
  const attended = guests.filter((g) => g.state === "inside" || g.state === "out");
  const noShow = guests.filter((g) => g.state === "no_show" || g.state === "no_entry").length;
  const pax = attended.reduce((a, g) => a + g.pax, 0);
  const inside = guests.filter((g) => g.state === "inside");
  const waiting = guests.filter((g) => g.state === "waiting");
  const names = inside.map((g) => g.nickname).join(", ");
  return (
    <div className="flex flex-col gap-3.5 lg:max-w-[820px]">
      <div className="flex flex-col gap-2 bg-ink p-5 text-white lg:p-6">
        <div className="font-mono text-[11px] font-medium text-white/60">
          {fmtNight(night.night, lang).toUpperCase()} · {t("จบแล้ว", "DONE")}
        </div>
        <div className="display text-[64px] leading-none">{t("ปิดคืนนี้แล้ว", "NIGHT CLOSED.")}</div>
        <div className="text-[14px] leading-snug text-white/80">
          {night.locked
            ? t("ล็อกแล้ว · เปลี่ยนได้โดย Full House เท่านั้น", "Locked. Only Full House can change it now.")
            : t(`ล็อกเวลา ${lockLabel} · หลังจากนั้นเปลี่ยนได้โดย Full House เท่านั้น`, `Locks at ${lockLabel}. After that only Full House can change it.`)}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-px border border-line bg-line">
        {[
          { l: t("มาแล้ว", "ATTENDED"), v: attended.length, c: "text-ok-ink" },
          { l: "NO-SHOW", v: noShow, c: "text-brand" },
          { l: "PAX", v: pax, c: "" },
        ].map((s) => (
          <div key={s.l} className="bg-white p-3">
            <div className="label" style={{ fontSize: 10 }}>
              {s.l}
            </div>
            <div className={cn("display mt-1 text-[32px] leading-none", s.c)}>{s.v}</div>
          </div>
        ))}
      </div>

      {inside.length > 0 && !night.locked && (
        <div className="bg-warn-soft px-3 py-2.5 text-[13px] font-semibold leading-snug text-warn-ink">
          {inside.length === 1
            ? t(`ยังมีแขก 1 คนข้างใน — เช็คเอาท์ ${names} ก่อนกลับ`, `1 guest still inside — check out ${names} before you leave.`)
            : t(`ยังมีแขก ${inside.length} คนข้างใน — เช็คเอาท์ ${names} ก่อนกลับ`, `${inside.length} guests still inside — check out ${names} before you leave.`)}
        </div>
      )}
      {waiting.length > 0 && !night.locked && (
        <div className="bg-chip px-3 py-2.5 text-[13px] leading-snug">
          {t(`${waiting.length} คนยังไม่ได้บันทึก · บันทึกในรายชื่อเต็ม`, `${waiting.length} not marked yet — mark them in the full list.`)}
        </div>
      )}

      <div className="border border-line bg-white">
        {guests.map((g) => {
          const b = closedBadge(g, t);
          return (
            <div key={g.id} className="flex flex-col gap-2 border-b border-hair px-4 py-3 last:border-b-0">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="flex items-center gap-2">
                    <span className="display truncate text-[20px] leading-none">{g.nickname}</span>
                    <KindTag kind={g.kind} />
                  </span>
                  <span className="font-mono text-[12px] font-medium text-muted">{timeLine(g, t, lang)}</span>
                </div>
                <span className={cn("shrink-0 px-2 py-1 font-mono text-[11px] font-semibold leading-none", b.cls)}>{b.text}</span>
              </div>
              {g.state === "inside" && !night.locked && (
                <ActionButton action={doorCheckOut.bind(null, g.id)} variant="ink" display size="md" block>
                  {t("เช็คเอาท์", "CHECK OUT")}
                </ActionButton>
              )}
            </div>
          );
        })}
      </div>

      {!night.locked && (
        <Link href="/door?view=list" className="self-start font-mono text-[12px] font-semibold text-brand">
          {t("ดูรายชื่อเต็ม · แก้ไข →", "OPEN FULL LIST · UNDO →")}
        </Link>
      )}
    </div>
  );
}
