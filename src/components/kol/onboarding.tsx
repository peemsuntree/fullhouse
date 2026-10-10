"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirm20, finishOnboarding, saveDocuments, savePayee, savePhotos, saveProfile, type PayeeInput, type ProfileInput } from "@/server/actions/kol";
import { useLang, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { BottomBar, FieldLabel, Headline, kolInput } from "./ui";
import { PhotoGrid, UploadTile, fmtSize, type Uploaded } from "./upload";
import { NoticePoints } from "./notice";
import { AREAS, BANKS, bankLabel } from "./constants";

export type OnboardingData = {
  step: number;
  profile: ProfileInput & { igHandle: string };
  photos: Uploaded[];
  payee: PayeeInput | null;
  prefilled: boolean;
  docs: { idCopy: Uploaded | null; bankBook: Uploaded | null; bank: string | null; last4: string | null };
  verified20: boolean;
  noticeVersion: string;
  consents: { pdpa: boolean; photos: boolean; notice: boolean };
};

const STEP_TITLE: [string, string][] = [
  ["โปรไฟล์", "PROFILE"],
  ["รูป", "PHOTOS"],
  ["รับเงิน", "PAYMENT"],
  ["เอกสาร", "DOCUMENTS"],
  ["อายุ 20+", "AGE 20+"],
  ["ยินยอม", "CONSENT"],
];
const NEXT_LABEL: [string, string][] = [
  ["รูป", "photos"],
  ["รับเงิน", "payment"],
  ["เอกสาร", "documents"],
  ["ยืนยันอายุ 20+", "confirm 20+"],
  ["ความยินยอม", "consent"],
  ["", ""],
];

const SECURE_NOTE: [string, string] = [
  "ข้อมูลนี้เข้ารหัส เห็นได้เฉพาะคุณและผู้ก่อตั้ง Full House · ทุกครั้งที่เปิดดูจะถูกบันทึก",
  "This is encrypted and visible only to you and the Full House founders · every view is logged",
];

/** K1 · 6-step onboarding: profile · photos · payment · documents · 20+ · consent. */
export function Onboarding({ data }: { data: OnboardingData }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const step = data.step;

  const [profile, setProfile] = useState(data.profile);
  const [photos, setPhotos] = useState<Uploaded[]>(data.photos);
  const [payee, setPayee] = useState<PayeeInput>(
    data.payee ?? { payeeType: "individual", legalName: "", taxId: "", address: "", bank: "", accountName: "", accountNo: "", promptPay: "", phone: data.profile.phone ?? "" },
  );
  const [idCopy, setIdCopy] = useState<Uploaded | null>(data.docs.idCopy);
  const [bankBook, setBankBook] = useState<Uploaded | null>(data.docs.bankBook);
  const [is20, setIs20] = useState(data.verified20);
  const [c, setC] = useState(data.consents);

  const go = (n: number) => router.push(`/kol/onboarding?step=${n}`);
  const run = (fn: () => Promise<{ error?: string } | undefined>, next: () => void) => {
    setErr(null);
    start(async () => {
      const r = await fn();
      if (r?.error) setErr(r.error);
      else next();
    });
  };

  const ready =
    step === 1
      ? !!profile.nickname.trim()
      : step === 2
        ? photos.length >= 3
        : step === 3
          ? !!payee.legalName.trim() && payee.taxId.replace(/\D/g, "").length === 13 && !!payee.address.trim() && (!!payee.accountNo.trim() || !!payee.promptPay.trim())
          : step === 4
            ? !!idCopy && !!bankBook
            : step === 5
              ? is20
              : c.pdpa && c.photos && c.notice;

  const next = () => {
    if (!ready || pending) return;
    const after = () => (step < 6 ? go(step + 1) : (router.push("/kol?welcome=1"), router.refresh()));
    if (step === 1) run(() => saveProfile(profile, { step: 1 }), after);
    else if (step === 2) run(() => savePhotos(photos.map((p) => p.id), { step: 2 }), after);
    else if (step === 3) run(() => savePayee(payee, { step: 3 }), after);
    else if (step === 4) run(() => saveDocuments({ idCopy: idCopy?.id ?? null, bankBook: bankBook?.id ?? null }, { step: 4, require: true }), after);
    else if (step === 5) run(() => confirm20(is20), after);
    else run(() => finishOnboarding(c), after);
  };

  const missingLabel =
    step === 2 && photos.length < 3
      ? t(`เพิ่มรูปอีก ${3 - photos.length} รูป`, `Add ${3 - photos.length} more photo${3 - photos.length > 1 ? "s" : ""}`)
      : step === 4 && (!idCopy || !bankBook)
        ? t(`อัปโหลดอีก ${(idCopy ? 0 : 1) + (bankBook ? 0 : 1)} ไฟล์`, `Upload ${(idCopy ? 0 : 1) + (bankBook ? 0 : 1)} more file${idCopy || bankBook ? "" : "s"}`)
        : null;
  const nextLabel = pending
    ? "…"
    : missingLabel ??
      (step === 6 ? t("เสร็จสิ้น · เริ่มรับงาน", "Finish · start taking jobs") : t(`ถัดไป · ${NEXT_LABEL[step - 1][0]}`, `Next · ${NEXT_LABEL[step - 1][1]}`));

  const pf = (k: keyof ProfileInput, l: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-1.5">
      <FieldLabel>{l}</FieldLabel>
      <input value={profile[k] ?? ""} onChange={(e) => setProfile((s) => ({ ...s, [k]: e.target.value }))} className={kolInput} {...props} />
    </label>
  );
  const yf = (k: keyof PayeeInput, l: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, missing?: boolean) => (
    <label className="flex flex-col gap-1.5">
      <FieldLabel>{l}</FieldLabel>
      <input
        value={String(payee[k] ?? "")}
        onChange={(e) => setPayee((s) => ({ ...s, [k]: e.target.value }))}
        className={cn(kolInput, missing && !String(payee[k] ?? "").trim() && "border-brand")}
        {...props}
      />
    </label>
  );

  return (
    <>
      <div>
        <Headline size={44}>{STEP_TITLE[step - 1][lang === "th" ? 0 : 1]}</Headline>
        <div className="mt-1 text-[14px] text-muted">
          {
            [
              t("ชื่อที่ร้านจะเห็น และช่องทางติดต่อของคุณ", "The name venues see, and how we reach you"),
              t("รูปตัวคุณ 3 รูปขึ้นไป · ร้านเห็นรูปเหล่านี้ใน shortlist (มีลายน้ำ Full House)", "3+ photos of you · venues see them on shortlists (with a Full House watermark)"),
              t("ใช้สำหรับโอนค่าตอบแทนหลังจบแต่ละคืน และออกหนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ)", "Used to pay you after each night and to issue your withholding tax certificates (50 ทวิ)"),
              t("ใช้ยืนยันตัวตนและบัญชีรับเงิน · ต้องครบก่อนรับเงินครั้งแรก", "Confirms who you are and your bank account · needed before your first payment"),
              t("Full House ทำงานกับคนอายุ 20 ปีขึ้นไปเท่านั้น", "Full House only works with people aged 20 or over"),
              t("อ่านและยอมรับก่อนเริ่มรับงาน", "Read and accept before your first job"),
            ][step - 1]
          }
        </div>
      </div>

      {step === 1 && (
        <>
          <div className="flex items-center justify-between border border-line bg-white px-3.5 py-3">
            <span className="text-[13px] text-muted">IG</span>
            <span className="font-mono text-[13px] font-semibold">@{data.profile.igHandle}</span>
          </div>
          {pf("nickname", t("ชื่อเล่น", "NICKNAME"), { maxLength: 40 })}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1.5">
              <FieldLabel>{t("เพศ", "GENDER")}</FieldLabel>
              <select value={profile.gender ?? ""} onChange={(e) => setProfile((s) => ({ ...s, gender: e.target.value }))} className={kolInput}>
                <option value="">—</option>
                <option value="F">{t("หญิง", "Female")}</option>
                <option value="M">{t("ชาย", "Male")}</option>
                <option value="X">{t("อื่นๆ", "Other")}</option>
              </select>
            </label>
            {pf("birthYear", t("ปีเกิด (ค.ศ. หรือ พ.ศ.)", "BIRTH YEAR"), { inputMode: "numeric", maxLength: 4, placeholder: "2001" })}
          </div>
          {pf("phone", t("เบอร์โทร", "PHONE"), { inputMode: "tel", autoComplete: "tel" })}
          {pf("email", t("อีเมล", "EMAIL"), { type: "email", autoComplete: "email" })}
          {pf("tiktok", t("TIKTOK (ไม่บังคับ)", "TIKTOK (optional)"), { autoCapitalize: "none" })}
          <AreaChips value={profile.area ?? ""} onChange={(area) => setProfile((s) => ({ ...s, area }))} />
        </>
      )}

      {step === 2 && (
        <>
          <span className="font-mono text-[11px] font-medium text-muted">
            {t("หน้าชัด ไม่มีฟิลเตอร์หนัก · รูปแรกคือรูปหลัก", "Clear face, no heavy filters · the first photo is your main one")} · {Math.min(photos.length, 3)}/3
          </span>
          <PhotoGrid value={photos} onChange={setPhotos} max={8} cols={3} />
        </>
      )}

      {step === 3 && (
        <>
          {data.prefilled && <div className="bg-brand-soft px-3 py-2.5 text-[13px] text-brand">{t("Full House กรอกข้อมูลบางส่วนให้แล้ว — ตรวจสอบให้ถูกต้อง", "Full House filled in some details for you — please check them")}</div>}
          <div className="flex flex-col gap-1.5">
            <FieldLabel>{t("ประเภทผู้รับเงิน", "PAYEE TYPE")}</FieldLabel>
            <div className="grid grid-cols-2 border border-edge bg-white">
              {(["individual", "company"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPayee((s) => ({ ...s, payeeType: k }))}
                  className={cn("h-[46px] font-semibold", payee.payeeType === k ? "bg-ink text-white" : "text-ink")}
                >
                  {k === "individual" ? t("บุคคลธรรมดา", "Individual") : t("บริษัท", "Company")}
                </button>
              ))}
            </div>
          </div>
          {yf("legalName", payee.payeeType === "company" ? t("ชื่อบริษัท ตามหนังสือรับรอง", "COMPANY NAME") : t("ชื่อ-นามสกุล ตามบัตรประชาชน", "FULL NAME AS ON YOUR ID"), {}, true)}
          {yf("taxId", t("เลขประจำตัวผู้เสียภาษี (13 หลัก)", "TAX ID (13 DIGITS)"), { inputMode: "numeric", maxLength: 17 }, true)}
          <label className="flex flex-col gap-1.5">
            <FieldLabel>{payee.payeeType === "company" ? t("ที่อยู่บริษัท", "COMPANY ADDRESS") : t("ที่อยู่ตามบัตร", "ADDRESS AS ON YOUR ID")}</FieldLabel>
            <textarea
              value={payee.address}
              onChange={(e) => setPayee((s) => ({ ...s, address: e.target.value }))}
              rows={2}
              placeholder={t("กรอกที่อยู่", "Enter your address")}
              className={cn(kolInput, "py-2.5", !payee.address.trim() && "border-brand")}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <FieldLabel>{t("ธนาคาร", "BANK")}</FieldLabel>
            <select value={payee.bank} onChange={(e) => setPayee((s) => ({ ...s, bank: e.target.value }))} className={kolInput}>
              <option value="">{t("เลือกธนาคาร ▾", "Choose a bank ▾")}</option>
              {BANKS.map((b) => (
                <option key={b.code} value={b.code}>
                  {lang === "th" ? b.th : b.en} · {b.code}
                </option>
              ))}
            </select>
          </label>
          {yf("accountName", t("ชื่อบัญชี", "ACCOUNT NAME"), { placeholder: t("ตรงกับชื่อตามบัตร", "Same as your legal name") })}
          {yf("accountNo", t("เลขที่บัญชี", "ACCOUNT NUMBER"), { inputMode: "numeric", maxLength: 20 })}
          {yf("promptPay", t("พร้อมเพย์ (ไม่บังคับ)", "PROMPTPAY (optional)"), { inputMode: "numeric", maxLength: 17 })}
          {yf("phone", t("เบอร์ติดต่อเรื่องการโอน", "PHONE FOR PAYMENTS"), { inputMode: "tel" })}
          <div className="text-[12px] leading-normal text-muted">{t(...SECURE_NOTE)}</div>
        </>
      )}

      {step === 4 && (
        <>
          <DocCard
            kind="id_copy"
            th="สำเนาบัตรประชาชน"
            en="ID CARD COPY · FRONT"
            value={idCopy}
            onChange={setIdCopy}
            hint={t(
              "เซ็นสำเนาถูกต้อง และเขียนกำกับ “ใช้สำหรับ Full House เท่านั้น” · ปิดศาสนาและกรุ๊ปเลือดได้",
              "Sign it as a true copy and write “For Full House only” · you may cover religion and blood type",
            )}
          />
          <DocCard
            kind="bank_book"
            th="สำเนาหน้าสมุดบัญชี"
            en="BOOK BANK COPY · FIRST PAGE"
            value={bankBook}
            onChange={setBankBook}
            hint={t(
              `หน้าที่มีชื่อบัญชีและเลขบัญชี${data.docs.last4 ? ` · ต้องตรงกับ ${bankLabel(data.docs.bank, "th")} •••${data.docs.last4} ที่กรอกไว้` : ""}`,
              `The page with the account name and number${data.docs.last4 ? ` · must match ${bankLabel(data.docs.bank, "en")} •••${data.docs.last4}` : ""}`,
            )}
          />
          <div className="bg-brand-soft px-3 py-2.5 text-[12px] leading-normal text-brand">
            {t("ชื่อในสมุดบัญชีต้องตรงกับชื่อตามบัตร — ถ้าไม่ตรง Full House จะโอนไม่ได้", "The name in the bank book must match your ID — otherwise Full House can't pay you")}
          </div>
          <div className="text-[12px] leading-normal text-muted">
            {t("เก็บแบบเข้ารหัส เห็นเฉพาะคุณและผู้ก่อตั้ง · ทุกครั้งที่เปิดดูจะถูกบันทึก · ร้านไม่เห็นเอกสารนี้", "Stored encrypted, seen only by you and the founders · every view is logged · venues never see these")}
          </div>
        </>
      )}

      {step === 5 && (
        <>
          {data.profile.birthYear && (
            <div className="flex flex-col gap-2 border border-line bg-white p-4">
              <span className="font-mono text-[11px] font-medium text-muted">{t("ปีเกิด", "BIRTH YEAR")}</span>
              <span className="display text-[36px] leading-none">
                {data.profile.birthYear} · {t("พ.ศ.", "BE")} {Number(data.profile.birthYear) + 543}
              </span>
            </div>
          )}
          <Check on={is20} onChange={setIs20}>
            {t(
              "ฉันยืนยันว่าอายุ 20 ปีบริบูรณ์ขึ้นไป · Full House จะตรวจกับสำเนาบัตรประชาชนที่ส่งมา",
              "I confirm I'm 20 or older · Full House checks this against your ID copy",
            )}
          </Check>
          <div className="text-[12px] leading-normal text-muted">
            {t("ถ้าข้อมูลไม่ตรง Full House จะระงับการโอนเงินจนกว่าจะตรวจสอบเสร็จ", "If this doesn't match, Full House holds payments until it's checked")}
          </div>
        </>
      )}

      {step === 6 && (
        <>
          <NoticePoints version={data.noticeVersion} />
          <Check on={c.pdpa} onChange={(v) => setC((s) => ({ ...s, pdpa: v }))}>
            {t(
              "PDPA · ยินยอมให้ Full House เก็บและใช้ข้อมูลส่วนตัว ข้อมูลรับเงิน และเอกสารของฉัน เพื่อจัดงานและจ่ายเงิน",
              "PDPA · I agree that Full House stores and uses my personal data, payment details and documents to arrange nights and pay me",
            )}
          </Check>
          <Check on={c.photos} onChange={(v) => setC((s) => ({ ...s, photos: v }))}>
            {t("แชร์รูปให้ร้าน · ร้านที่ Full House เสนอชื่อฉันเห็นรูป (มีลายน้ำ) ชื่อเล่น ประเภท และผู้ติดตาม", "Photo sharing · venues I'm put forward to see my photos (watermarked), nickname, type and followers")}
          </Check>
          <Check on={c.notice} onChange={(v) => setC((s) => ({ ...s, notice: v }))}>
            {t(`ฉันอ่านและยอมรับ KOL Notice ฉบับ ${data.noticeVersion}`, `I've read and accept KOL Notice ${data.noticeVersion}`)}
          </Check>
        </>
      )}

      {err && <div className="bg-brand-soft px-3 py-2.5 text-[13px] font-semibold text-brand">{err}</div>}

      <BottomBar className="grid grid-cols-[1fr_2fr] gap-2">
        <button
          type="button"
          onClick={() => (step > 1 ? go(step - 1) : router.push("/kol"))}
          className="h-14 border-[1.5px] border-edge bg-white text-[15px] font-semibold text-ink"
        >
          {step > 1 ? t("ย้อนกลับ", "Back") : t("ไว้ทีหลัง", "Later")}
        </button>
        <button type="button" onClick={next} disabled={!ready || pending} className={cn("h-14 text-[16px] font-bold text-white", ready ? "bg-brand" : "bg-edge")}>
          {nextLabel}
        </button>
      </BottomBar>
    </>
  );
}

function Check({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className={cn("flex items-start gap-2.5 border bg-white p-3.5 text-left text-[13px] leading-normal", on ? "border-ink" : "border-line")}>
      <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center text-[12px]", on ? "bg-ink text-white" : "border-[1.5px] border-edge bg-white")}>{on ? "✓" : ""}</span>
      <span>{children}</span>
    </button>
  );
}

export function AreaChips({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const list = value ? value.split(/,\s*/).filter(Boolean) : [];
  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel>{t("ย่านที่สะดวก", "AREAS YOU PREFER")}</FieldLabel>
      <div className="flex flex-wrap gap-1.5">
        {AREAS.map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => onChange((list.includes(a) ? list.filter((x) => x !== a) : [...list, a]).join(", "))}
            className={cn("border px-3 py-2 text-[13px] font-semibold", list.includes(a) ? "border-ink bg-ink text-white" : "border-line bg-white text-ink")}
          >
            {a}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Document upload card (K1 step 4, K7). */
export function DocCard({
  kind,
  th,
  en,
  value,
  onChange,
  hint,
}: {
  kind: "id_copy" | "bank_book";
  th: string;
  en: string;
  value: Uploaded | null;
  onChange: (f: Uploaded) => void;
  hint: string;
}) {
  const t = useT();
  const lang = useLang();
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className={cn("flex flex-col border-2 bg-white", value ? "border-line" : "border-brand")}>
      <div className="flex items-start justify-between gap-2.5 p-3.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-[16px] font-bold">{lang === "th" ? th : en.split(" · ")[0]}</span>
          <span className="font-mono text-[11px] font-medium text-muted">{en}</span>
        </div>
        <span className={cn("shrink-0 px-2 py-1 font-mono text-[11px] font-semibold", value ? "bg-ok-soft text-ok-ink" : "bg-brand-soft text-brand")}>
          {value ? t("✓ อัปโหลดแล้ว", "✓ Uploaded") : t("ยังไม่มี", "Missing")}
        </span>
      </div>
      <UploadTile
        kind={kind}
        accept="image/*,application/pdf"
        onUploaded={(f) => {
          setErr(null);
          onChange(f);
        }}
        onError={setErr}
        className={cn(
          "relative mx-3.5 flex aspect-[16/10] flex-col items-center justify-center gap-1.5 overflow-hidden border-[1.5px] border-dashed text-[14px] text-muted",
          value ? "stripes border-ok" : "border-edge bg-paper",
        )}
      >
        {({ busy }) =>
          busy ? (
            <span className="font-semibold text-ink">{t("กำลังอัปโหลด…", "Uploading…")}</span>
          ) : value ? (
            <>
              {value.url && !value.pdf && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={value.url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" />
              )}
              <span className="relative font-mono text-[10px] font-medium text-faint">
                {[value.name, fmtSize(value.size)].filter(Boolean).join(" · ") || t("ไฟล์ที่อัปโหลด", "Uploaded file")}
              </span>
              <span className="relative text-[12px] font-semibold text-ink">{t("แตะเพื่อเปลี่ยนไฟล์", "Tap to change the file")}</span>
            </>
          ) : (
            <>
              <span className="display text-[28px] text-brand">+</span>
              <span className="font-semibold text-ink">{t("ถ่ายรูป หรือเลือกไฟล์", "Take a photo or choose a file")}</span>
              <span className="text-[12px]">JPG, PNG, PDF · {t("ไม่เกิน 10 MB", "max 10 MB")}</span>
            </>
          )
        }
      </UploadTile>
      <div className="px-3.5 pb-3.5 pt-3 text-[12px] leading-[1.55] text-muted">{hint}</div>
      {err && <div className="px-3.5 pb-3 text-[12px] font-semibold text-brand">{err}</div>}
    </div>
  );
}
