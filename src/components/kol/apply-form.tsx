"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitApplication, type ApplyInput } from "@/server/actions/kol";
import { useLang, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { PageHeader } from "@/components/shell/page-header";
import { BottomBar, FieldLabel, KolTop, kolInput } from "./ui";
import { PhotoGrid, UploadTile, type Uploaded } from "./upload";
import { AREAS, KOL_TYPES, WEEK_DAYS } from "./constants";
import { LangToggle } from "@/components/ui/client";

export type ApplyInitial = Omit<ApplyInput, "igShot" | "photos" | "declared20" | "idNumber"> & {
  igShot: Uploaded | null;
  photos: Uploaded[];
  hasIdNumber: boolean;
  editing: boolean;
};

/** K0 · Apply to join — IG screenshot + 3+ photos + details + 20+/PDPA. */
export function ApplyForm({ initial, footer }: { initial: ApplyInitial; footer?: React.ReactNode }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [v, setV] = useState({ ...initial, idNumber: "" });
  const [ig, setIg] = useState<Uploaded | null>(initial.igShot);
  const [photos, setPhotos] = useState<Uploaded[]>(initial.photos);
  const [agree, setAgree] = useState(initial.editing);
  const [err, setErr] = useState<string | null>(null);
  const [igErr, setIgErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const days = v.nightsPreferred ? v.nightsPreferred.split(/,\s*/).filter(Boolean) : [];
  const areas = v.area ? v.area.split(/,\s*/).filter(Boolean) : [];
  const toggleList = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

  const missing = !ig ? "ig" : photos.length < 3 ? "photos" : !v.nickname.trim() || !v.igHandle.trim() ? "fields" : !agree ? "agree" : null;
  const label = pending
    ? "…"
    : missing === "ig"
      ? t("เพิ่มภาพหน้าจอ IG ก่อน", "Add your IG screenshot first")
      : missing === "photos"
        ? t(`เพิ่มรูปอีก ${3 - photos.length} รูป`, `Add ${3 - photos.length} more photo${3 - photos.length > 1 ? "s" : ""}`)
        : missing === "fields"
          ? t("กรอกชื่อเล่นและ IG", "Fill in nickname and IG")
          : missing === "agree"
            ? t("ยืนยันอายุ 20+ และ PDPA", "Confirm 20+ and PDPA")
            : initial.editing
              ? t("บันทึกการแก้ไข", "Save changes")
              : t("ส่งใบสมัคร", "Send application");

  const submit = () => {
    if (missing || pending) return;
    setErr(null);
    start(async () => {
      const r = await submitApplication({
        ...v,
        igShot: ig?.id ?? null,
        photos: photos.map((p) => p.id),
        declared20: agree,
      });
      if (r?.error) {
        setErr(r.error);
        window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
      } else {
        router.replace("/kol/apply");
        router.refresh();
      }
    });
  };

  const field = (k: keyof typeof v, l: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-1.5">
      <FieldLabel>{l}</FieldLabel>
      <input value={String(v[k] ?? "")} onChange={set(k)} className={kolInput} {...props} />
    </label>
  );

  return (
    <div className="flex flex-col gap-3.5 px-4 pb-36 pt-4">
      <div className="lg:hidden">
        <KolTop
          right={
            <div className="flex items-center gap-2">
              <LangToggle />
              <span className="bg-ink px-2 py-1 font-mono text-[11px] font-semibold text-white">{t("ใบสมัคร", "APPLICATION")}</span>
            </div>
          }
        />
      </div>
      <PageHeader
        title="APPLY TO JOIN"
        sub={t("Full House คัดเลือกทุกคนด้วยตัวเอง · กรอกให้ครบ ทีมจะตอบภายใน 3 วัน", "Full House reviews every profile by hand · fill everything in, we reply within 3 days")}
        rightClassName="hidden lg:block"
        right={
          <div className="flex items-center gap-2">
            <LangToggle />
            <span className="bg-ink px-2 py-1 font-mono text-[11px] font-semibold text-white">{t("ใบสมัคร", "APPLICATION")}</span>
          </div>
        }
      />

      <div className="flex flex-col gap-2">
        <FieldLabel>{t("รูปที่ 1 · ภาพหน้าจอโปรไฟล์ IG (บังคับ)", "Photo 1 · IG profile screenshot (required)")}</FieldLabel>
        <UploadTile
          kind="ig_screenshot"
          onUploaded={(f) => {
            setIgErr(null);
            setIg(f);
          }}
          onError={setIgErr}
          className={cn("grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3 border-2 bg-white p-2.5 text-left", ig ? "border-solid border-ok" : "border-dashed border-brand")}
        >
          {({ busy }) => (
            <>
              <div className={cn("relative flex aspect-[9/16] items-center justify-center overflow-hidden", ig ? "stripes" : "bg-paper")}>
                {ig?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={ig.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <span className="whitespace-pre-line text-center font-mono text-[9px] font-semibold text-faint">{busy ? "…" : "+ IG\nSCREENSHOT"}</span>
                )}
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[14px] font-bold">{ig ? (ig.name ?? "ig_profile.png") : t("+ เพิ่มภาพหน้าจอโปรไฟล์ IG", "+ Add IG profile screenshot")}</span>
                <span className="text-[12px] leading-normal text-muted">
                  {t(
                    "ต้องเห็น @handle รูปโปรไฟล์ จำนวนผู้ติดตาม และจำนวนโพสต์ชัดเจน · ไม่ครอปตัวเลข",
                    "Show your @handle, profile photo, followers and post count clearly · don't crop the numbers",
                  )}
                </span>
                <span className={cn("font-mono text-[11px] font-semibold", ig ? "text-ok-ink" : "text-brand")}>
                  {busy ? t("กำลังอัปโหลด…", "Uploading…") : ig ? t("✓ อัปโหลดแล้ว · แตะเพื่อเปลี่ยน", "✓ Uploaded · tap to change") : t("ยังไม่มี", "Not added")}
                </span>
              </div>
            </>
          )}
        </UploadTile>
        {igErr && <span className="text-[12px] font-semibold text-brand">{igErr}</span>}
        <span className="mt-1 font-mono text-[11px] font-medium text-muted">
          {t("รูปตัวคุณ 3 รูปขึ้นไป · หน้าชัด ไม่มีฟิลเตอร์หนัก", "3+ photos of you · clear face, no heavy filters")} · {Math.min(photos.length, 3)}/3
        </span>
        <PhotoGrid value={photos} onChange={setPhotos} max={8} />
      </div>

      {field("nickname", t("ชื่อเล่น", "NICKNAME"), { autoComplete: "nickname", maxLength: 40 })}
      {field("igHandle", "IG HANDLE", { placeholder: "@yourname", autoCapitalize: "none", autoCorrect: "off" })}
      {field("followers", t("ผู้ติดตาม IG", "IG FOLLOWERS"), { inputMode: "numeric", placeholder: "9,800" })}
      {field("tiktok", t("TIKTOK (ไม่บังคับ)", "TIKTOK (optional)"), { placeholder: "@yourname", autoCapitalize: "none" })}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1.5">
          <FieldLabel>{t("ประเภท", "TYPE")}</FieldLabel>
          <select value={v.type} onChange={set("type")} className={kolInput}>
            <option value="">{t("เลือก ▾", "Choose ▾")}</option>
            {KOL_TYPES.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        {field("subtype", t("แนว", "STYLE"), { placeholder: t("เช่น House, Fashion", "e.g. House, Fashion") })}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1.5">
          <FieldLabel>{t("เพศ", "GENDER")}</FieldLabel>
          <select value={v.gender} onChange={set("gender")} className={kolInput}>
            <option value="">{t("เลือก ▾", "Choose ▾")}</option>
            <option value="F">{t("หญิง", "Female")}</option>
            <option value="M">{t("ชาย", "Male")}</option>
            <option value="X">{t("อื่นๆ", "Other")}</option>
          </select>
        </label>
        {field("age", t("อายุ", "AGE"), { inputMode: "numeric", maxLength: 2 })}
        {field("phone", t("เบอร์โทร", "PHONE"), { inputMode: "tel", autoComplete: "tel" })}
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t("ย่านที่สะดวก", "AREAS YOU PREFER")}</FieldLabel>
        <div className="flex flex-wrap gap-1.5">
          {AREAS.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setV((s) => ({ ...s, area: toggleList(areas, a).join(", ") }))}
              className={cn("border px-3 py-2 text-[13px] font-semibold", areas.includes(a) ? "border-ink bg-ink text-white" : "border-line bg-white text-ink")}
            >
              {a}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t("คืนที่ว่างบ่อย", "NIGHTS YOU'RE USUALLY FREE")}</FieldLabel>
        <div className="grid grid-cols-7 border border-line bg-white">
          {WEEK_DAYS.map((d) => (
            <button
              key={d.en}
              type="button"
              onClick={() => setV((s) => ({ ...s, nightsPreferred: WEEK_DAYS.filter((x) => toggleList(days, d.en).includes(x.en)).map((x) => x.en).join(", ") }))}
              className={cn("h-11 text-[13px] font-semibold", days.includes(d.en) ? "bg-ink text-white" : "text-ink")}
            >
              {lang === "th" ? d.th : d.en}
            </button>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-1.5">
        <FieldLabel>{t("เคยร่วมงานกับร้าน / แบรนด์", "PAST WORK WITH VENUES / BRANDS")}</FieldLabel>
        <textarea value={v.pastWork} onChange={set("pastWork")} rows={2} className={cn(kolInput, "py-2.5")} placeholder={t("เช่น Sugar Ray, Heineken event", "e.g. Sugar Ray, Heineken event")} />
      </label>
      {field("referral", t("รู้จัก Full House จาก (ไม่บังคับ)", "HOW YOU HEARD OF US (optional)"))}
      <label className="flex flex-col gap-1.5">
        <FieldLabel>{t("เลขบัตรประชาชน (ไม่บังคับ)", "THAI ID NUMBER (optional)")}</FieldLabel>
        <input
          value={v.idNumber}
          onChange={set("idNumber")}
          inputMode="numeric"
          maxLength={17}
          className={kolInput}
          placeholder={initial.hasIdNumber ? t("บันทึกไว้แล้ว · กรอกใหม่เพื่อเปลี่ยน", "Saved · type again to change") : "1 2345 67890 12 3"}
        />
      </label>

      <button type="button" onClick={() => setAgree((a) => !a)} className="flex items-start gap-2.5 text-left text-[13px] leading-normal">
        <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center text-[12px]", agree ? "bg-ink text-white" : "border-[1.5px] border-edge bg-white")}>{agree ? "✓" : ""}</span>
        {t(
          "ฉันอายุ 20 ปีขึ้นไป และยินยอมให้ Full House ใช้ข้อมูลนี้เพื่อพิจารณาใบสมัคร (PDPA)",
          "I'm 20 or older and agree that Full House may use this information to review my application (PDPA)",
        )}
      </button>
      {err && <div className="bg-brand-soft px-3 py-2.5 text-[13px] font-semibold text-brand">{err}</div>}
      {footer}

      <BottomBar>
        <button
          type="button"
          onClick={submit}
          disabled={!!missing || pending}
          className={cn("h-14 w-full text-[16px] font-bold text-white", missing ? "bg-edge" : "bg-brand")}
        >
          {label}
        </button>
      </BottomBar>
    </div>
  );
}
