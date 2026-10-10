"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Photo } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { approveApplication, declineApplication, undoApplication } from "@/server/actions/pic";

export type AppRow = {
  id: string;
  nickname: string;
  photo: string | null;
  type: string;
  followers: string;
  rest: string;
  rating: string;
  pax: number;
  guests: { photo: string | null; nickname: string | null }[];
  price: string;
  net: string;
  hint: string;
  at: string;
  state: "pending" | "approved" | "declined" | "auto";
};

export type AppGroup = {
  venueNightId: string;
  venue: string;
  night: string;
  nightShort: string;
  slots: number | null;
  filled: number;
  budget: string;
  rows: AppRow[];
};

const COLS = "44px minmax(0,1.2fr) 64px 50px 56px 104px 96px 70px 72px 230px";

export function ApplicationsBoard({ groups, lowPct }: { groups: AppGroup[]; lowPct: number }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-4 lg:gap-[18px]">
      {groups.map((g) => (
        <div key={g.venueNightId} className="flex flex-col gap-2 lg:gap-0 lg:border lg:border-line lg:bg-white">
          {/* desktop header */}
          <div className="hidden items-center justify-between gap-4 border-b border-line bg-[#FAF8F6] px-[18px] py-3.5 lg:flex">
            <div className="flex items-baseline gap-3">
              <span className="display text-[26px]">{g.venue}</span>
              <span className="font-mono text-[12px] font-medium text-muted">{g.night}</span>
            </div>
            <div className="flex gap-[18px] font-mono text-[12px] font-semibold">
              <span>
                SLOTS {g.filled}/{g.slots ?? "—"} FILLED ON LIST
              </span>
              <span className="text-muted">BUDGET LEFT {g.budget}</span>
            </div>
          </div>
          {/* phone header */}
          <div className="flex items-baseline justify-between lg:hidden">
            <span className="display text-[22px]">
              {g.venue} · {g.nightShort}
            </span>
            <span className="font-mono text-[11px] font-semibold text-muted">
              SLOTS {g.filled}/{g.slots ?? "—"}
            </span>
          </div>
          <div className="label hidden gap-2.5 border-b border-hair px-[18px] py-2 lg:grid" style={{ gridTemplateColumns: COLS, fontSize: 10.5 }}>
            <span />
            <span>KOL · TYPE</span>
            <span className="text-right">FOLLOW.</span>
            <span className="text-right">REST</span>
            <span className="text-right">RATING</span>
            <span>{t("ราคาร้าน · ตั้งเอง", "VENUE PRICE · SET")}</span>
            <span>{t("KOL ได้รับ", "NET PAY")}</span>
            <span className="text-right">MARGIN</span>
            <span>{t("สมัคร", "APPLIED")}</span>
            <span />
          </div>
          {g.rows.map((r) => (
            <AppRowView key={r.id} r={r} lowPct={lowPct} />
          ))}
        </div>
      ))}
    </div>
  );
}

function AppRowView({ r, lowPct }: { r: AppRow; lowPct: number }) {
  const t = useT();
  const router = useRouter();
  const [price, setPrice] = useState(r.price);
  const [net, setNet] = useState(r.net);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const p = Number(price || 0);
  const n = Number(net || 0);
  const margin = p - n;
  const low = p > 0 && (margin / p) * 100 < lowPct;
  const marginTxt = `฿${margin.toLocaleString("en-US")}`;
  const pendingRow = r.state === "pending";
  const act = (fn: () => Promise<unknown>) => {
    setErr(null);
    start(async () => {
      const res = (await fn()) as { error?: string } | undefined;
      if (res?.error) setErr(res.error);
      router.refresh();
    });
  };
  const paxLabel = r.pax > 1 ? `${r.pax} PAX · +${r.pax - 1} GUEST${r.pax > 2 ? "S" : ""}` : "SOLO";
  const guests = (
    <div className="flex items-center gap-[3px]">
      {Array.from({ length: Math.max(0, r.pax - 1) }, (_, i) => (
        <Photo key={i} src={r.guests[i]?.photo} className="h-6 w-5 border border-edge" />
      ))}
      <span className="font-mono text-[10px] font-semibold">{paxLabel}</span>
    </div>
  );
  const done = !pendingRow && (
    <div
      className={cn(
        "flex items-center justify-between px-2.5 font-bold",
        r.state === "approved" ? "bg-ok-soft text-ok-ink" : "bg-chip text-muted",
      )}
    >
      <span className="py-2 text-[12px] lg:text-[12px]">
        {r.state === "approved"
          ? t("✓ อยู่ใน shortlist แล้ว", "✓ On the shortlist")
          : r.state === "auto"
            ? t("ไม่ผ่านอัตโนมัติ · ร้านเคยให้ Not a fit", "Auto-declined · venue passed as Not a fit")
            : t("ไม่ผ่าน · แจ้ง KOL แล้ว", "Declined · KOL told")}
      </span>
      {r.state !== "auto" && (
        <button type="button" disabled={pending} onClick={() => act(() => undoApplication(r.id))} className="py-2 pl-2 font-mono text-[10px] font-semibold">
          {pending ? "…" : "UNDO"}
        </button>
      )}
    </div>
  );
  const moneyInput = (v: string, set: (s: string) => void, strong: boolean, h: string) => (
    <label className={cn("flex items-center gap-0.5 bg-white px-1.5", h, strong ? "border-[1.5px] border-ink" : "border border-edge", !pendingRow && "opacity-60")}>
      <span className="font-mono text-[12px] font-semibold">฿</span>
      <input
        value={v}
        disabled={!pendingRow}
        inputMode="numeric"
        onChange={(e) => set(e.target.value.replace(/[^\d]/g, ""))}
        className="w-full min-w-0 bg-transparent font-mono text-[13px] font-semibold outline-none"
      />
    </label>
  );

  return (
    <>
      {/* desktop row */}
      <div
        className={cn("hidden items-center gap-2.5 border-b border-hair px-[18px] py-2.5 text-[13px] lg:grid", r.state === "approved" && "bg-[#F3FAF6]", r.state === "auto" && "opacity-55")}
        style={{ gridTemplateColumns: COLS }}
      >
        <Photo src={r.photo} className="h-10 w-10" />
        <div className="flex min-w-0 flex-col gap-[3px]">
          <span className="display truncate text-[20px]">{r.nickname}</span>
          <span className="truncate font-mono text-[11px] font-medium text-muted">{r.type}</span>
          {guests}
        </div>
        <span className="text-right font-mono text-[12px] font-medium">{r.followers}</span>
        <span className="text-right font-mono text-[12px] font-semibold">{r.rest}</span>
        <span className="text-right font-mono text-[12px] font-medium">{r.rating}</span>
        <div className="flex flex-col gap-0.5">
          {moneyInput(price, setPrice, true, "h-[34px]")}
          <span className="font-mono text-[9.5px] font-medium text-faint">{r.hint}</span>
        </div>
        <div className="self-start">{moneyInput(net, setNet, false, "h-[34px]")}</div>
        <span className={cn("text-right font-mono text-[12px] font-semibold", low ? "text-warn-ink" : "text-ok-ink")}>{marginTxt}</span>
        <span className="font-mono text-[11px] font-medium text-muted">{r.at}</span>
        <div className="flex flex-col gap-1">
          {pendingRow ? (
            <div className="grid grid-cols-[1.5fr_1fr] gap-1.5">
              <button type="button" disabled={pending || !price} onClick={() => act(() => approveApplication(r.id, price, net))} className="h-10 bg-ink text-[13px] font-bold text-white disabled:opacity-40">
                {pending ? "…" : t("อนุมัติ → shortlist", "Approve → shortlist")}
              </button>
              <button type="button" disabled={pending} onClick={() => act(() => declineApplication(r.id))} className="h-10 border-[1.5px] border-edge bg-white text-[13px] font-bold">
                {t("ไม่ผ่าน", "Decline")}
              </button>
            </div>
          ) : (
            done
          )}
          {err && <span className="text-[11px] font-semibold text-brand">{err}</span>}
        </div>
      </div>

      {/* phone card */}
      <div className={cn("flex flex-col border border-line bg-white lg:hidden", r.state === "auto" && "opacity-55")}>
        <div className="flex items-center gap-3 px-3.5 py-3">
          <Photo src={r.photo} className="h-12 w-12 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="display truncate text-[22px]">{r.nickname}</span>
            <span className="font-mono text-[11px] font-medium text-muted">
              {r.followers} · {t("พัก", "rest")} {r.rest} · ★ {r.rating}
            </span>
            <div className="mt-0.5">{guests}</div>
          </div>
        </div>
        {pendingRow && (
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 px-3.5 pb-3">
            <div className="flex flex-col gap-[3px]">
              <span className="font-mono text-[10px] font-medium text-muted">
                {t("ราคาร้าน", "Price")} · {r.hint}
              </span>
              {moneyInput(price, setPrice, true, "h-11")}
            </div>
            <div className="flex flex-col gap-[3px]">
              <span className="font-mono text-[10px] font-medium text-muted">{t("KOL ได้รับ", "Net pay")}</span>
              {moneyInput(net, setNet, false, "h-11")}
            </div>
            <div className="pb-1.5 text-right">
              <div className="font-mono text-[10px] font-medium text-muted">MARGIN</div>
              <div className={cn("font-mono text-[14px] font-semibold", low ? "text-warn-ink" : "text-ok-ink")}>{marginTxt}</div>
            </div>
          </div>
        )}
        {err && <span className="px-3.5 pb-2 text-[12px] font-semibold text-brand">{err}</span>}
        {pendingRow ? (
          <div className="grid grid-cols-[1.5fr_1fr] border-t border-line">
            <button type="button" disabled={pending || !price} onClick={() => act(() => approveApplication(r.id, price, net))} className="h-[50px] bg-ink text-[15px] font-bold text-white disabled:opacity-40">
              {pending ? "…" : t("อนุมัติ", "Approve")}
            </button>
            <button type="button" disabled={pending} onClick={() => act(() => declineApplication(r.id))} className="h-[50px] border-l border-line bg-white text-[15px] font-bold">
              {t("ไม่ผ่าน", "Decline")}
            </button>
          </div>
        ) : (
          <div className="text-[13px]">{done}</div>
        )}
      </div>
    </>
  );
}
