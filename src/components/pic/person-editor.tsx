"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Photo } from "@/components/ui";
import { DrawerClose } from "@/components/ui/client";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { followersFull, followersShort, followersTyping } from "@/lib/money";
import { addPhotoAction, picBlacklistAction, removePhotoAction, updatePersonAction, type PersonEdit } from "@/server/actions/pic";
import type { PersonData } from "@/app/pic/_lib/roster";

const LISTS = [
  { k: "main", l: "Main" },
  { k: "kol", l: "KOL" },
  { k: "ff", l: "F&F" },
  { k: "reserve", l: "Reserve" },
];
const STATUSES = [
  { k: "new", l: "New" },
  { k: "contacted", l: "Contacted" },
  { k: "confirmed", l: "Confirmed" },
  { k: "active", l: "Active" },
  { k: "inactive", l: "Inactive" },
];
const OFFER: Record<string, string> = { standard_bottle: "Standard Bottle", premium_bottle: "Premium Bottle", bottle_service: "Bottle Service" };
const FEE: Record<string, string> = { none: "No fee", standard: "Standard", upper: "Upper", content: "Content" };
const PAYEE_FIELD: Record<string, [string, string]> = {
  legal_name: ["ชื่อตามบัตร", "legal name"],
  tax_id: ["เลขผู้เสียภาษี", "tax ID"],
  address: ["ที่อยู่", "address"],
  bank_account: ["บัญชี", "bank account"],
  bank_book: ["สมุดบัญชี", "bank book"],
  id_copy: ["สำเนาบัตร", "ID copy"],
  verified_20: ["ยืนยัน 20+", "20+ check"],
  needs_review: ["รอผู้ก่อตั้งตรวจ", "founder review"],
};

const parseFollowersSafe = (v: string) => Number(v.replace(/\D/g, "")) || null;

/** P8 edit — PIC fields only (no tiers, no ID / bank). Every save is logged. */
export function PersonEditor({ data, closeHref, types, framed = true }: { data: PersonData; closeHref: string; types: string[]; framed?: boolean }) {
  const t = useT();
  const router = useRouter();
  const p = data.person;
  const initial: PersonEdit = {
    nickname: p.nickname,
    igHandle: p.igHandle,
    type: p.type ?? "",
    subtype: p.subtype ?? "",
    gender: p.gender ?? "",
    followers: followersFull(p.followers),
    phone: p.phone ?? "",
    email: p.email ?? "",
    area: p.area ?? "",
    tiktok: p.tiktok ?? "",
    picUserId: p.picUserId ?? "",
    lists: p.lists,
    status: p.status,
    remarks: p.remarks ?? "",
  };
  const [f, setF] = useState<PersonEdit>(initial);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [showHist, setShowHist] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const locked = p.status === "blacklisted";
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);

  const set = <K extends keyof PersonEdit>(k: K, v: PersonEdit[K]) => {
    if (k === "followers") v = followersTyping(v as string) as PersonEdit[K];
    setF((x) => ({ ...x, [k]: v }));
    setOk(false);
  };
  const save = () => {
    setErr(null);
    start(async () => {
      const r = await updatePersonAction(p.id, f, reason);
      if (r && "error" in r && r.error) setErr(r.error);
      else {
        setOk(true);
        setReason("");
        router.refresh();
      }
    });
  };
  const upload = (files: FileList | null) => {
    if (!files?.length) return;
    const fd = new FormData();
    for (const file of Array.from(files)) fd.append("photos", file);
    setErr(null);
    start(async () => {
      const r = await addPhotoAction(p.id, fd);
      if (r && "error" in r && r.error) setErr(r.error);
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    });
  };
  const removePhoto = (id: string) =>
    start(async () => {
      await removePhotoAction(id);
      router.refresh();
    });

  const input = (
    k: keyof PersonEdit,
    label: string,
    opts: { mono?: boolean; list?: string; type?: string; placeholder?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"] } = {},
  ) => (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="label" style={{ fontSize: 10 }}>
        {label}
      </span>
      <input
        value={f[k] as string}
        onChange={(e) => set(k, e.target.value as never)}
        disabled={locked}
        list={opts.list}
        type={opts.type}
        inputMode={opts.inputMode}
        placeholder={opts.placeholder}
        className={cn("h-10 w-full min-w-0 border border-edge bg-white px-2.5 text-[13px] outline-none focus:border-ink disabled:bg-paper", opts.mono && "font-mono")}
      />
    </label>
  );

  const payeeOk = data.payeeMissing.length === 0;
  const notOnboarded = p.onboardingStatus !== "complete";

  return (
    <div className={framed ? "flex flex-col border-2 border-ink bg-white" : "flex flex-col bg-white"}>
      <div className="flex items-start justify-between gap-3 border-b border-line p-4">
        <div className="min-w-0">
          <div className="label">{t("แก้ไข", "EDIT")}</div>
          <div className="display truncate text-[40px]">{p.nickname}</div>
          <div className="truncate font-mono text-[12px] font-medium text-muted">@{p.igHandle}</div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <button type="button" onClick={() => setShowHist((v) => !v)} className="font-mono text-[11px] font-semibold text-brand">
            {showHist ? t("ปิด HISTORY", "HIDE HISTORY") : "HISTORY"}
          </button>
          <DrawerClose href={closeHref} />
        </div>
      </div>

      {showHist && (
        <div className="max-h-[320px] overflow-y-auto border-b border-line bg-[#FAF8F6]">
          {data.history.length === 0 && <div className="p-4 text-[12px] text-muted">{t("ยังไม่มีประวัติ", "No history yet")}</div>}
          {data.history.map((h) => (
            <div key={h.id} className="border-b border-hair px-4 py-2 text-[12px]">
              <div className="font-mono text-[10.5px] text-muted">
                {h.at} · {h.by}
              </div>
              <div className="break-words">{h.what}</div>
              {h.reason && <div className="text-muted">“{h.reason}”</div>}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 p-4">
        {locked && (
          <div className="bg-brand-soft px-3 py-2.5 text-[13px] text-brand">
            {t("ถูกระงับ (Blacklist) · ยกเลิกได้เฉพาะผู้ก่อตั้ง", "Blacklisted · only founders can lift")}
          </div>
        )}
        <div className="grid grid-cols-4 gap-1">
          {data.photos.slice(0, 7).map((ph) => (
            <div key={ph.id} className="group relative">
              <Photo src={ph.url} ratio="3/4" />
              {!locked && (
                <button
                  type="button"
                  onClick={() => removePhoto(ph.id)}
                  className="absolute right-0.5 top-0.5 hidden h-6 w-6 items-center justify-center bg-ink/80 text-[11px] text-white group-hover:flex"
                  aria-label="remove"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          {!locked && (
            <label className="flex aspect-[3/4] cursor-pointer items-center justify-center border-[1.5px] border-dashed border-edge text-[12px] text-muted">
              {pending ? "…" : t("+ รูป", "+ photo")}
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
            </label>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {input("nickname", "NICKNAME")}
          {input("igHandle", "IG HANDLE", { mono: true })}
          {input("type", "TYPE", { list: "pic-types" })}
          {input("subtype", "SUBTYPE")}
          {input(
            "followers",
            `FOLLOWERS${f.followers ? ` · ${followersShort(parseFollowersSafe(f.followers))}` : ""}${p.followersCheckedAt ? t(` · เช็ค ${p.followersCheckedAt.slice(5)}`, ` · checked ${p.followersCheckedAt.slice(5)}`) : ""}`,
            { mono: true, placeholder: "88,213", inputMode: "numeric" },
          )}
          <label className="flex min-w-0 flex-col gap-1">
            <span className="label" style={{ fontSize: 10 }}>
              PIC
            </span>
            <select
              value={f.picUserId}
              disabled={locked}
              onChange={(e) => set("picUserId", e.target.value)}
              className="h-10 w-full border border-edge bg-white px-2 text-[13px] outline-none focus:border-ink"
            >
              <option value="">—</option>
              {data.staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {input("phone", t("เบอร์", "PHONE"), { type: "tel" })}
          {input("email", "EMAIL", { type: "email" })}
          {input("area", t("ย่าน", "AREA"))}
          {input("tiktok", "TIKTOK", { mono: true })}
          <datalist id="pic-types">
            {types.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="label" style={{ fontSize: 10 }}>
            LISTS
          </span>
          <div className="flex flex-wrap gap-1">
            {LISTS.map((l) => {
              const on = f.lists.includes(l.k);
              return (
                <button
                  key={l.k}
                  type="button"
                  disabled={locked}
                  onClick={() => set("lists", on ? f.lists.filter((x) => x !== l.k) : [...f.lists, l.k])}
                  className={cn("h-[34px] border px-3 text-[13px] font-semibold", on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink")}
                >
                  {l.l}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="label" style={{ fontSize: 10 }}>
            STATUS
          </span>
          <div className="flex flex-wrap gap-1">
            {STATUSES.map((s) => (
              <button
                key={s.k}
                type="button"
                disabled={locked}
                onClick={() => set("status", s.k)}
                className={cn("h-[34px] border px-2.5 text-[12px] font-semibold", f.status === s.k ? "border-ink bg-ink text-white" : "border-line bg-white text-ink")}
              >
                {s.l}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px border border-line bg-line">
          <div className="bg-[#FAF8F6] p-2.5">
            <div className="label" style={{ fontSize: 10 }}>
              DEFAULT OFFER · TIER
            </div>
            <div className="text-[13px] font-semibold">
              {OFFER[p.defaultOffer] ?? p.defaultOffer} · {FEE[p.defaultFeeTier] ?? p.defaultFeeTier}
            </div>
            <div className="text-[11px] text-faint">{t("ผู้ก่อตั้งเป็นคนตั้ง", "Set by founders")}</div>
          </div>
          <div className="bg-[#FAF8F6] p-2.5">
            <div className="label" style={{ fontSize: 10 }}>
              PAYEE
            </div>
            <div className={cn("text-[13px] font-semibold", payeeOk ? "text-ok-ink" : "text-brand")}>
              {payeeOk
                ? t("✓ พร้อมจ่าย", "✓ Ready to pay")
                : notOnboarded
                  ? t("Onboarding ยังไม่เสร็จ", "Onboarding not finished")
                  : t(`ขาด ${data.payeeMissing.length} อย่าง`, `${data.payeeMissing.length} missing`)}
            </div>
            <div className="text-[11px] text-faint">
              {payeeOk
                ? t("ไม่แสดงบัตร / บัญชี", "ID / bank not shown")
                : data.payeeMissing.map((m) => t(...(PAYEE_FIELD[m] ?? [m, m]))).join(", ")}
            </div>
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className="label" style={{ fontSize: 10 }}>
            REMARKS
          </span>
          <textarea
            value={f.remarks}
            disabled={locked}
            onChange={(e) => set("remarks", e.target.value)}
            className="min-h-[56px] border border-edge px-2.5 py-2 text-[13px] leading-normal outline-none focus:border-ink"
          />
        </label>
        {dirty && (
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("เหตุผล (ไม่บังคับ)", "Reason (optional)")}
            className="h-10 border border-edge px-2.5 text-[13px] outline-none focus:border-ink"
          />
        )}
        {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
        {ok && !dirty && <span className="text-[12px] font-semibold text-ok-ink">✓ {t("บันทึกแล้ว", "Saved")}</span>}
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <button type="button" onClick={() => setF(initial)} disabled={!dirty || pending} className="h-[46px] border-[1.5px] border-edge bg-white text-[14px] font-semibold disabled:opacity-50">
            {t("ยกเลิก", "Reset")}
          </button>
          <button type="button" onClick={save} disabled={!dirty || pending || locked} className="h-[46px] bg-ink text-[15px] font-bold text-white disabled:opacity-40">
            {pending ? "…" : t("บันทึก · ลงประวัติ", "Save · log it")}
          </button>
        </div>
        {!locked && <BlacklistBox personId={p.id} name={p.nickname} />}
      </div>
    </div>
  );
}

/** Blacklist with a required reason. Cancels future bookings; founders are told. */
function BlacklistBox({ personId, name }: { personId: string; name: string }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="self-start text-[12px] font-semibold text-brand underline underline-offset-2">
        {t(`Blacklist ${name}`, `Blacklist ${name}`)}
      </button>
    );
  const go = () => {
    setErr(null);
    start(async () => {
      const r = await picBlacklistAction(personId, reason);
      if (r && "error" in r && r.error) setErr(r.error);
      else router.refresh();
    });
  };
  return (
    <div className="flex flex-col gap-2 border-[1.5px] border-brand p-3">
      <div className="label text-brand">BLACKLIST · {name.toUpperCase()}</div>
      <div className="text-[12px] text-muted">
        {t("ยกเลิกงานที่จะถึงทั้งหมด · ร้านไม่เห็นเหตุผล", "Cancels all upcoming bookings · venues never see the reason")}
      </div>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={t("เหตุผล (จำเป็น)", "Reason (required)")}
        className="min-h-[64px] border border-edge px-2.5 py-2 text-[13px] outline-none focus:border-ink"
      />
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <button type="button" onClick={() => setOpen(false)} disabled={pending} className="h-[42px] border-[1.5px] border-edge bg-white text-[13px] font-semibold">
          {t("ยกเลิก", "Cancel")}
        </button>
        <button type="button" onClick={go} disabled={pending || reason.trim().length < 3} className="h-[42px] bg-brand text-[14px] font-bold text-white disabled:opacity-40">
          {pending ? "…" : "Blacklist"}
        </button>
      </div>
    </div>
  );
}
