"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Photo } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { normalizeHandle } from "@/lib/handles";
import { cn } from "@/lib/cn";
import { quickAddFF, searchWalkIn, walkInAction, type WalkInHit } from "@/server/actions/pic";

/**
 * P4 · Add walk-in F&F: search the roster (F&F + KOL), pax, optional price / pay
 * (F&F case by case), check in straight away. Allowed over the venue's slots —
 * the PIC tells the venue first.
 */
export function WalkInPanel({
  venueNightId,
  slotsLeft,
  backHref,
  bare,
}: {
  venueNightId: string;
  slotsLeft: number | null;
  backHref?: string;
  bare?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; items: WalkInHit[] }>({ q: "", items: [] });
  const [created, setCreated] = useState<WalkInHit | null>(null);
  const [sel, setSel] = useState<WalkInHit | null>(null);
  const [pax, setPax] = useState(1);
  const [price, setPrice] = useState("");
  const [net, setNet] = useState("");
  const [adding, setAdding] = useState(false);
  const [nn, setNn] = useState({ nickname: "", ig: "", phone: "" });
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const s = q.trim();
    if (!s) return;
    let live = true;
    const h = setTimeout(async () => {
      const r = await searchWalkIn(venueNightId, s).catch(() => []);
      if (live) setFound({ q: s, items: r });
    }, 200);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [q, venueNightId]);

  const searched = q.trim() && found.q === q.trim() ? found.items : [];
  const hits = created && !searched.some((h) => h.id === created.id) ? [created, ...searched] : searched;
  const over = slotsLeft !== null && pax > slotsLeft;
  const canPick = (h: WalkInHit) => !h.notAllowed && !h.bookedAt && !h.onThisList;

  const submit = () => {
    if (!sel) return;
    setErr(null);
    start(async () => {
      const r = await walkInAction({ venueNightId, personId: sel.id, pax, venuePrice: price, netPay: net });
      if (r && "error" in r && r.error) {
        setErr(r.error);
        return;
      }
      setOk(t(`เพิ่ม ${sel.nickname} · ${pax} คน · เช็คอินแล้ว`, `${sel.nickname} · ${pax} pax checked in`));
      setSel(null);
      setQ("");
      setPax(1);
      setPrice("");
      setNet("");
      router.refresh();
      if (backHref) router.push(backHref);
    });
  };

  const createNew = () => {
    setErr(null);
    start(async () => {
      const r = await quickAddFF({ nickname: nn.nickname, igHandle: nn.ig, phone: nn.phone });
      if ("error" in r && r.error) {
        setErr(r.error);
        return;
      }
      if (!("id" in r)) return;
      const hit: WalkInHit = { id: r.id, nickname: r.nickname, igHandle: r.igHandle, kind: "F&F", photo: null, times: 0, bookedAt: null, onThisList: false, notAllowed: false };
      setSel(hit);
      setCreated(hit);
      setQ(r.nickname);
      setAdding(false);
      setNn({ nickname: "", ig: "", phone: "" });
    });
  };

  const body = (
    <div className="flex flex-col gap-3.5">
      {over && (
        <div className="bg-warn-soft px-3 py-2.5 text-[13px] leading-snug text-warn-ink">
          {t(
            `ช่องว่างคืนนี้ ${Math.max(0, slotsLeft ?? 0)} — เพิ่มได้ แต่จะเกินจำนวนที่ร้านเปิด แจ้งร้านก่อน`,
            `${Math.max(0, slotsLeft ?? 0)} slots left tonight — you can add, but it goes over what the venue opened. Tell the venue first.`,
          )}
        </div>
      )}
      {ok && <div className="bg-ok-soft px-3 py-2.5 text-[13px] text-ok-ink">✓ {ok}</div>}
      <label className="flex h-12 items-center gap-2.5 border-2 border-ink bg-white px-3">
        <span>⌕</span>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOk(null);
          }}
          placeholder={t("ชื่อเล่น, IG หรือเบอร์", "Nickname, IG or phone")}
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
        />
      </label>
      {(q.trim() || adding) && (
        <div className="border border-line bg-white">
          {hits.map((h) => {
            const on = sel?.id === h.id;
            const pickable = canPick(h);
            return (
              <button
                key={h.id}
                type="button"
                disabled={!pickable}
                onClick={() => setSel(on ? null : h)}
                className={cn("flex w-full items-center gap-2.5 border-b border-hair px-3 py-2.5 text-left", on && "bg-brand-soft", !pickable && "cursor-default")}
              >
                <Photo src={h.photo} className="h-10 w-10 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="display truncate text-[20px]">{h.nickname}</span>
                  <span className="truncate font-mono text-[11px] font-medium text-muted">
                    @{h.igHandle} · {h.kind}
                    {h.bookedAt ? t(` · จองที่ ${h.bookedAt} คืนนี้`, ` · booked at ${h.bookedAt} tonight`) : h.times ? t(` · มาแล้ว ${h.times} ครั้ง`, ` · ${h.times} nights`) : ""}
                  </span>
                </div>
                {h.notAllowed ? (
                  <span className="font-mono text-[10px] font-semibold text-brand">NOT ALLOWED</span>
                ) : h.bookedAt ? (
                  <span className="font-mono text-[10px] font-semibold text-faint">BOOKED</span>
                ) : h.onThisList ? (
                  <span className="font-mono text-[10px] font-semibold text-faint">{t("อยู่ในลิสต์แล้ว", "ON LIST")}</span>
                ) : on ? (
                  <span className="flex h-[26px] w-[26px] items-center justify-center bg-brand text-white">✓</span>
                ) : null}
              </button>
            );
          })}
          {q.trim() && !hits.length && !adding && <div className="px-3 py-2.5 text-[13px] text-muted">{t("ไม่พบในระบบ", "Not in the roster")}</div>}
          {!adding ? (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setNn((x) => ({ ...x, nickname: x.nickname || q.trim() }));
              }}
              className="block w-full px-3 py-2.5 text-left text-[14px] font-semibold text-brand"
            >
              + {t("เพิ่มคนใหม่ที่ไม่มีบัญชี", "Add someone new (no account)")}
            </button>
          ) : (
            <div className="flex flex-col gap-2 p-3">
              <span className="label" style={{ fontSize: 10 }}>
                {t("F&F ใหม่ · บันทึกลง roster", "NEW F&F · saved to the roster")}
              </span>
              <input
                value={nn.nickname}
                onChange={(e) => setNn({ ...nn, nickname: e.target.value })}
                placeholder={t("ชื่อเล่น", "Nickname")}
                className="h-11 border border-edge px-3 text-[14px] outline-none focus:border-ink"
              />
              <input
                value={nn.ig}
                onChange={(e) => setNn({ ...nn, ig: e.target.value })}
                placeholder="@instagram"
                className="h-11 border border-edge px-3 font-mono text-[14px] outline-none focus:border-ink"
              />
              {nn.ig && <span className="font-mono text-[11px] text-muted">{t("บันทึกเป็น", "Saved as")}: {normalizeHandle(nn.ig) || "—"}</span>}
              <input
                value={nn.phone}
                onChange={(e) => setNn({ ...nn, phone: e.target.value })}
                placeholder={t("เบอร์ (ไม่บังคับ)", "Phone (optional)")}
                inputMode="tel"
                className="h-11 border border-edge px-3 text-[14px] outline-none focus:border-ink"
              />
              <div className="grid grid-cols-[1fr_2fr] gap-2">
                <button type="button" onClick={() => setAdding(false)} className="h-11 border-[1.5px] border-edge bg-white text-[14px] font-semibold">
                  {t("ยกเลิก", "Cancel")}
                </button>
                <button
                  type="button"
                  disabled={pending || !nn.nickname.trim() || !normalizeHandle(nn.ig)}
                  onClick={createNew}
                  className="h-11 bg-ink text-[14px] font-bold text-white disabled:opacity-40"
                >
                  {pending ? "…" : t("บันทึก F&F", "Save F&F")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="label">{t("จำนวนคน (PAX)", "PEOPLE (PAX)")}</span>
        <div className="grid grid-cols-4 border border-line bg-white">
          {[1, 2, 3, 4].map((n) => {
            const on = n < 4 ? pax === n : pax >= 4;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setPax(n)}
                className={cn("display h-11 text-[20px] lg:h-11", on ? "bg-ink text-white" : "bg-white text-ink")}
              >
                {n < 4 ? n : "4+"}
              </button>
            );
          })}
        </div>
        {pax >= 4 && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPax(Math.max(4, pax - 1))} className="h-10 w-10 border border-edge bg-white text-[17px]">
              −
            </button>
            <span className="display w-10 text-center text-[24px]">{pax}</span>
            <button type="button" onClick={() => setPax(Math.min(20, pax + 1))} className="h-10 w-10 border border-edge bg-white text-[17px]">
              +
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="label">{t("ราคาร้าน / ค่าตอบแทน (ไม่บังคับ)", "VENUE PRICE / PAY (OPTIONAL)")}</span>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="flex h-11 items-center gap-1 border border-line bg-white px-2.5 font-mono text-[14px]">
            <span className="text-faint">฿</span>
            <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" placeholder="0" className="min-w-0 flex-1 bg-transparent outline-none" />
          </label>
          <label className="flex h-11 items-center gap-1 border border-line bg-white px-2.5 font-mono text-[14px]">
            <span className="text-faint">฿</span>
            <input value={net} onChange={(e) => setNet(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" placeholder="0" className="min-w-0 flex-1 bg-transparent outline-none" />
          </label>
        </div>
        <span className="text-[11px] text-muted">{t("ซ้าย: ราคาร้าน · ขวา: KOL/F&F ได้รับ", "Left: venue price · right: pay to the guest")}</span>
      </div>

      {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
      <button
        type="button"
        disabled={!sel || pending}
        onClick={submit}
        className="h-[52px] bg-brand text-[16px] font-bold text-white disabled:bg-edge"
      >
        {pending
          ? "…"
          : sel
            ? t(`เพิ่ม ${sel.nickname.toUpperCase()} · ${pax} คน · เช็คอินเลย`, `Add ${sel.nickname.toUpperCase()} · ${pax} pax · check in`)
            : t("เลือกคนก่อน", "Pick someone first")}
      </button>
    </div>
  );

  if (bare) return body;
  return (
    <div className="flex flex-col gap-3.5 border-2 border-ink bg-white p-[18px]">
      <span className="label">{t("เพิ่ม F&F WALK-IN", "ADD F&F WALK-IN")}</span>
      {body}
    </div>
  );
}
