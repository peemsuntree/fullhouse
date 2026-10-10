"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Photo } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { confirmPick, declinePick, undoPick } from "@/server/actions/pic";

export type QueueRow = {
  id: string;
  groupKey: string;
  groupLabel: string;
  nickname: string;
  handle: string;
  photo: string | null;
  venueNight: string;
  price: string;
  net: string;
  pax: number;
  ago: string;
  phone: string | null;
  line: boolean;
  state: "pending" | "confirmed" | "kol" | "declined";
};

const COLS = "52px minmax(0,1fr) minmax(0,1fr) 90px 90px 96px 124px 250px";

export function ConfirmQueue({ rows }: { rows: QueueRow[] }) {
  const t = useT();
  const groups: { key: string; label: string; rows: QueueRow[] }[] = [];
  for (const r of rows) {
    const g = groups.find((x) => x.key === r.groupKey);
    if (g) g.rows.push(r);
    else groups.push({ key: r.groupKey, label: r.groupLabel, rows: [r] });
  }
  return (
    <div className="flex flex-col gap-4">
      {/* desktop */}
      <div className="hidden border border-line bg-white lg:block">
        <div className="label grid gap-3 border-b border-line px-[18px] py-2.5" style={{ gridTemplateColumns: COLS, fontSize: 10.5 }}>
          <span />
          <span>KOL</span>
          <span>{t("ร้าน · คืน", "VENUE · NIGHT")}</span>
          <span className="text-right">{t("ราคาร้าน", "VENUE PRICE")}</span>
          <span className="text-right">{t("KOL ได้รับ", "NET PAY")}</span>
          <span>{t("เลือกเมื่อ", "PICKED")}</span>
          <span>{t("ติดต่อ", "CONTACT")}</span>
          <span />
        </div>
        {groups.map((g) => (
          <div key={g.key}>
            <div className="border-b border-hair bg-[#FAF8F6] px-[18px] py-1.5 font-mono text-[11px] font-semibold text-muted">{g.label}</div>
            {g.rows.map((r) => (
              <Row key={r.id} r={r} layout="desk" />
            ))}
          </div>
        ))}
      </div>
      {/* phone */}
      <div className="flex flex-col gap-3 lg:hidden">
        {groups.map((g) => (
          <div key={g.key} className="flex flex-col gap-2">
            <span className="font-mono text-[11px] font-semibold text-muted">{g.label}</span>
            {g.rows.map((r) => (
              <Row key={r.id} r={r} layout="phone" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const REASONS: [string, string][] = [
  ["ติดงานอื่น", "Another job"],
  ["ไม่สบาย", "Unwell"],
  ["ติดต่อไม่ได้", "Can't reach"],
];

function Row({ r, layout }: { r: QueueRow; layout: "desk" | "phone" }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");

  const act = (fn: () => Promise<{ error?: string } | object>) => {
    setErr(null);
    start(async () => {
      const res = (await fn()) as { error?: string };
      if (res?.error) setErr(res.error);
      setAsking(false);
      router.refresh();
    });
  };

  const contact = (
    <div className={cn("flex gap-1.5", layout === "phone" && "gap-2")}>
      {r.phone ? (
        <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className={cn("flex h-10 items-center justify-center border border-edge px-3 text-[13px] font-semibold", layout === "phone" && "flex-1")}>
          {t("โทร", "Call")}
        </a>
      ) : (
        <span className={cn("flex h-10 items-center justify-center border border-line px-3 text-[13px] text-faint", layout === "phone" && "flex-1")}>{t("ไม่มีเบอร์", "No phone")}</span>
      )}
      <span
        title={r.line ? t("เชื่อม LINE แล้ว", "On LINE") : t("ยังไม่เชื่อม LINE", "Not on LINE")}
        className={cn(
          "flex h-10 items-center justify-center border px-3 text-[13px] font-semibold",
          r.line ? "border-line-app text-[#06A045]" : "border-line text-faint",
          layout === "phone" && "flex-1",
        )}
      >
        LINE{r.line ? " ✓" : ""}
      </span>
    </div>
  );

  const done =
    r.state === "pending" ? null : (
      <div
        className={cn(
          "flex items-center justify-between px-3 font-bold",
          layout === "desk" ? "h-11 text-[13px]" : "h-[54px] px-3.5 text-[14px]",
          r.state === "declined" ? "bg-brand-soft text-brand" : "bg-ok-soft text-ok-ink",
        )}
      >
        <span>
          {r.state === "declined"
            ? t("ไม่ว่าง · ช่องว่างกลับไปให้ร้านเลือกใหม่", "Unavailable · slot back to the venue")
            : r.state === "kol"
              ? t("✓ KOL กดรับในแอปแล้ว · แจ้งร้านแล้ว", "✓ KOL accepted in the app · venue told")
              : t("✓ ยืนยันแล้ว · แจ้งร้านแล้ว", "✓ Confirmed · venue told")}
        </span>
        <button
          type="button"
          disabled={pending}
          onClick={() => act(() => undoPick(r.id, r.state as "confirmed" | "kol" | "declined"))}
          className="p-2 font-mono text-[10px] font-semibold disabled:opacity-50"
        >
          UNDO
        </button>
      </div>
    );

  const buttons =
    r.state !== "pending" ? (
      done
    ) : asking ? (
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-1">
          {REASONS.map(([th, en]) => {
            const v = t(th, en);
            return (
              <button
                key={th}
                type="button"
                onClick={() => setReason(reason === v ? "" : v)}
                className={cn("h-8 px-2 text-[12px] font-semibold", reason === v ? "bg-ink text-white" : "border border-edge bg-white")}
              >
                {v}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-[1fr_1.4fr] gap-1.5">
          <button type="button" onClick={() => setAsking(false)} className="h-10 border border-edge bg-white text-[13px]">
            {t("กลับ", "Back")}
          </button>
          <button type="button" disabled={pending} onClick={() => act(() => declinePick(r.id, reason || null))} className="h-10 bg-brand text-[13px] font-bold text-white disabled:opacity-50">
            {pending ? "…" : t("ยืนยัน · ไม่ว่าง", "Confirm unavailable")}
          </button>
        </div>
      </div>
    ) : (
      <div className={cn("grid", layout === "desk" ? "grid-cols-[1.4fr_1fr] gap-1.5" : "grid-cols-[1.5fr_1fr]")}>
        <button
          type="button"
          disabled={pending}
          onClick={() => act(() => confirmPick(r.id))}
          className={cn("bg-ok font-bold text-white disabled:opacity-50", layout === "desk" ? "h-11 text-[15px]" : "h-[54px] text-[16px]")}
        >
          {pending ? "…" : t("ยืนยันแล้ว", "Confirmed")}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setAsking(true)}
          className={cn(
            "bg-white font-bold text-ink",
            layout === "desk" ? "h-11 border-[1.5px] border-edge text-[15px]" : "h-[54px] border-l border-line text-[16px]",
          )}
        >
          {t("ไม่ว่าง", "Unavailable")}
        </button>
      </div>
    );

  if (layout === "desk") {
    return (
      <div className="grid items-center gap-3 border-b border-hair px-[18px] py-3 last:border-b-0" style={{ gridTemplateColumns: COLS }}>
        <Photo src={r.photo} className="h-12 w-12" />
        <div className="flex min-w-0 flex-col">
          <span className="display truncate text-[24px]">{r.nickname}</span>
          <span className="truncate font-mono text-[11px] font-medium text-muted">
            @{r.handle}
            {r.pax > 1 ? ` · PAX ${r.pax}` : ""}
          </span>
        </div>
        <span className="text-[14px] font-semibold">{r.venueNight}</span>
        <span className="text-right font-mono text-[13px] font-semibold">{r.price}</span>
        <span className="text-right font-mono text-[13px] font-medium text-muted">{r.net}</span>
        <span className="font-mono text-[12px] font-medium text-muted">{r.ago}</span>
        {contact}
        <div className="flex flex-col gap-1">
          {buttons}
          {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
        </div>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col border bg-white", r.state === "pending" ? "border-line" : r.state === "declined" ? "border-brand" : "border-ok")}>
      <div className="flex flex-col gap-2.5 p-3.5">
        <div className="flex items-center gap-3">
          <Photo src={r.photo} className="h-[52px] w-[52px] shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="display truncate text-[26px]">{r.nickname}</span>
            <span className="truncate font-mono text-[11px] font-medium text-muted">
              @{r.handle}
              {r.pax > 1 ? ` · PAX ${r.pax}` : ""}
            </span>
          </div>
          <span className="text-right font-mono text-[11px] font-semibold text-muted">{r.ago}</span>
        </div>
        <div className="grid grid-cols-[1.3fr_1fr_1fr] border-y border-hair">
          <div className="flex flex-col gap-0.5 py-2">
            <span className="label" style={{ fontSize: 10 }}>
              {t("ร้าน · คืน", "VENUE · NIGHT")}
            </span>
            <span className="text-[13px] font-semibold">{r.venueNight}</span>
          </div>
          <div className="flex flex-col gap-0.5 border-l border-hair py-2 pl-2.5">
            <span className="label" style={{ fontSize: 10 }}>
              {t("ราคาร้าน", "PRICE")}
            </span>
            <span className="font-mono text-[13px] font-semibold">{r.price}</span>
          </div>
          <div className="flex flex-col gap-0.5 border-l border-hair py-2 pl-2.5">
            <span className="label" style={{ fontSize: 10 }}>
              {t("KOL ได้รับ", "NET PAY")}
            </span>
            <span className="font-mono text-[13px] font-semibold">{r.net}</span>
          </div>
        </div>
        {contact}
        {asking && buttons}
        {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
      </div>
      {!asking && <div className="border-t border-line">{buttons}</div>}
    </div>
  );
}
