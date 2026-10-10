"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/ui/client";
import {
  requestDeletion,
  revealPayee,
  saveDocuments,
  savePayee,
  savePhotos,
  saveProfile,
  type PayeeDetails,
  type PayeeInput,
  type ProfileInput,
} from "@/server/actions/kol";
import { useLang, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { FieldLabel, kolInput } from "./ui";
import { PhotoGrid, UploadTile, type Uploaded } from "./upload";
import { AreaChips } from "./onboarding";
import { BANKS, bankLabel } from "./constants";

/* ───────── photos ───────── */

export function PhotosStrip({ photos }: { photos: Uploaded[] }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(photos);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <div className="grid grid-cols-3 gap-1">
        {[0, 1, 2].map((i) => {
          const p = photos[i];
          const last = i === 2;
          return (
            <button key={i} type="button" onClick={() => (setList(photos), setOpen(true))} className="relative aspect-[3/4] overflow-hidden">
              {p?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
              ) : (
                <div className="stripes absolute inset-0" />
              )}
              {last && (
                <span className="absolute inset-0 flex items-center justify-center bg-ink/35 text-[13px] font-semibold text-white">
                  {photos.length > 3 ? `+${photos.length - 2}` : t("+ รูป", "+ Photo")}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("รูปของคุณ", "YOUR PHOTOS")}>
        <div className="flex flex-col gap-3">
          <span className="text-[13px] text-muted">{t("3 รูปขึ้นไป · รูปแรกคือรูปหลัก · ร้านเห็นแบบมีลายน้ำ", "3 or more · the first is your main photo · venues see them watermarked")}</span>
          <PhotoGrid value={list} onChange={setList} cols={3} />
          {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
          <button
            type="button"
            disabled={pending || list.length < 3}
            onClick={() =>
              start(async () => {
                const r = await savePhotos(list.map((p) => p.id));
                if (r?.error) setErr(r.error);
                else {
                  setOpen(false);
                  router.refresh();
                }
              })
            }
            className={cn("h-[54px] text-[16px] font-bold text-white", list.length >= 3 ? "bg-brand" : "bg-edge")}
          >
            {pending ? "…" : list.length < 3 ? t(`เพิ่มรูปอีก ${3 - list.length} รูป`, `Add ${3 - list.length} more`) : t("บันทึกรูป", "Save photos")}
          </button>
        </div>
      </Sheet>
    </>
  );
}

/* ───────── profile ───────── */

export function ProfileEdit({ initial }: { initial: ProfileInput }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const f = (k: keyof ProfileInput, l: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-1.5">
      <FieldLabel>{l}</FieldLabel>
      <input value={v[k] ?? ""} onChange={(e) => setV((s) => ({ ...s, [k]: e.target.value }))} className={kolInput} {...props} />
    </label>
  );
  return (
    <>
      <button type="button" onClick={() => (setV(initial), setOpen(true))} className="shrink-0 pb-1 font-mono text-[11px] font-semibold text-brand">
        {t("แก้ไข", "EDIT")}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("แก้ไขโปรไฟล์", "EDIT PROFILE")}>
        <div className="flex flex-col gap-3">
          {f("nickname", t("ชื่อเล่น", "NICKNAME"), { maxLength: 40 })}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1.5">
              <FieldLabel>{t("เพศ", "GENDER")}</FieldLabel>
              <select value={v.gender ?? ""} onChange={(e) => setV((s) => ({ ...s, gender: e.target.value }))} className={kolInput}>
                <option value="">—</option>
                <option value="F">{t("หญิง", "Female")}</option>
                <option value="M">{t("ชาย", "Male")}</option>
                <option value="X">{t("อื่นๆ", "Other")}</option>
              </select>
            </label>
            {f("birthYear", t("ปีเกิด", "BIRTH YEAR"), { inputMode: "numeric", maxLength: 4 })}
          </div>
          {f("phone", t("เบอร์โทร", "PHONE"), { inputMode: "tel" })}
          {f("email", t("อีเมล", "EMAIL"), { type: "email" })}
          {f("tiktok", "TIKTOK", { autoCapitalize: "none" })}
          <AreaChips value={v.area ?? ""} onChange={(area) => setV((s) => ({ ...s, area }))} />
          {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await saveProfile(v);
                if (r?.error) setErr(r.error);
                else {
                  setOpen(false);
                  router.refresh();
                }
              })
            }
            className="h-[54px] bg-brand text-[16px] font-bold text-white disabled:opacity-60"
          >
            {pending ? "…" : t("บันทึก", "Save")}
          </button>
          <span className="text-[12px] text-muted">{t("เปลี่ยน IG handle ได้ผ่าน PIC ของคุณเท่านั้น", "To change your IG handle, ask your PIC")}</span>
        </div>
      </Sheet>
    </>
  );
}

/* ───────── payment details ───────── */

export type MaskedRow = { l: string; v: string };

export function PayeePanel({ masked, hasPayee, needsReview }: { masked: MaskedRow[]; hasPayee: boolean; needsReview: boolean }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [full, setFull] = useState<PayeeDetails | null>(null);
  const [edit, setEdit] = useState<PayeeInput | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const reveal = () =>
    start(async () => {
      setErr(null);
      const r = await revealPayee();
      if ("error" in r) setErr(r.error);
      else setFull(r);
    });
  const openEdit = () =>
    start(async () => {
      setErr(null);
      const r = full ?? (await revealPayee());
      if ("error" in r) setEdit({ payeeType: "individual", legalName: "", taxId: "", address: "", bank: "", accountName: "", accountNo: "", promptPay: "", phone: "" });
      else {
        setFull(r);
        setEdit({ ...r });
      }
    });

  const rows: MaskedRow[] = full
    ? [
        { l: t("ผู้รับเงิน", "Payee"), v: full.payeeType === "company" ? t("บริษัท", "Company") : t("บุคคลธรรมดา", "Individual") },
        { l: t("ชื่อตามบัตร", "Legal name"), v: full.legalName || "—" },
        { l: t("เลขผู้เสียภาษี", "Tax ID"), v: full.taxId.replace(/^(\d)(\d{4})(\d{5})(\d{2})(\d)$/, "$1 $2 $3 $4 $5") || "—" },
        { l: t("ที่อยู่", "Address"), v: full.address || "—" },
        { l: t("บัญชี", "Account"), v: full.accountNo ? `${full.bank} ${full.accountNo}` : "—" },
        { l: t("ชื่อบัญชี", "Account name"), v: full.accountName || "—" },
        { l: t("พร้อมเพย์", "PromptPay"), v: full.promptPay || "—" },
      ]
    : masked;

  return (
    <>
      <div className="border border-line bg-white">
        {rows.map((r) => (
          <div key={r.l} className="flex justify-between gap-2.5 border-b border-hair px-3.5 py-3 last:border-b-0">
            <span className="shrink-0 text-[13px] text-muted">{r.l}</span>
            <span className="break-all text-right font-mono text-[13px] font-medium">{r.v}</span>
          </div>
        ))}
        <div className="grid grid-cols-2 border-t border-line">
          <button
            type="button"
            disabled={!hasPayee || pending}
            onClick={() => (full ? setFull(null) : reveal())}
            className="h-11 text-[13px] font-semibold text-ink disabled:opacity-40"
          >
            {pending && !edit ? "…" : full ? t("ซ่อน", "Hide") : t("แสดง", "Show")}
          </button>
          <button type="button" disabled={pending} onClick={openEdit} className="h-11 border-l border-line text-[13px] font-semibold text-brand">
            {hasPayee ? t("แก้ไขบัญชี", "Edit details") : t("เพิ่มข้อมูลรับเงิน", "Add details")}
          </button>
        </div>
      </div>
      {full && <span className="font-mono text-[10px] font-medium text-faint">{t("การเปิดดูครั้งนี้ถูกบันทึกแล้ว", "This view was logged")}</span>}
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
      <div className={cn("px-3 py-2.5 text-[12px] leading-normal", needsReview ? "bg-brand-soft text-brand" : "bg-warn-soft text-warn-ink")}>
        {needsReview
          ? t("ส่งข้อมูลบัญชีใหม่ให้ผู้ก่อตั้งตรวจแล้ว · ระหว่างนี้การโอนจะรอจนกว่าจะตรวจเสร็จ", "New bank details sent for founder review · payments wait until they're checked")
          : t(
              "แก้ไขบัญชีธนาคารต้องแนบสำเนาสมุดบัญชีใหม่ · ส่งให้ผู้ก่อตั้งตรวจก่อน ระหว่างนี้การโอนจะใช้บัญชีเดิม",
              "Changing your bank account needs a new bank book copy · a founder checks it first; until then we pay the old account",
            )}
      </div>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={t("แก้ไขข้อมูลรับเงิน", "EDIT PAYMENT DETAILS")}>
        {edit && (
          <PayeeEditForm
            orig={full}
            value={edit}
            onChange={setEdit}
            lang={lang}
            onSaved={() => {
              setEdit(null);
              setFull(null);
              router.refresh();
            }}
          />
        )}
      </Sheet>
    </>
  );
}

function PayeeEditForm({
  orig,
  value,
  onChange,
  lang,
  onSaved,
}: {
  orig: PayeeDetails | null;
  value: PayeeInput;
  onChange: (v: PayeeInput) => void;
  lang: "th" | "en";
  onSaved: () => void;
}) {
  const t = useT();
  const [bankBook, setBankBook] = useState<Uploaded | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const f = (k: keyof PayeeInput, l: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-1.5">
      <FieldLabel>{l}</FieldLabel>
      <input value={String(value[k] ?? "")} onChange={(e) => onChange({ ...value, [k]: e.target.value })} className={kolInput} {...props} />
    </label>
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 border border-edge bg-white">
        {(["individual", "company"] as const).map((k) => (
          <button key={k} type="button" onClick={() => onChange({ ...value, payeeType: k })} className={cn("h-[46px] font-semibold", value.payeeType === k ? "bg-ink text-white" : "")}>
            {k === "individual" ? t("บุคคลธรรมดา", "Individual") : t("บริษัท", "Company")}
          </button>
        ))}
      </div>
      {f("legalName", t("ชื่อตามบัตร / ชื่อบริษัท", "LEGAL NAME"))}
      {f("taxId", t("เลขผู้เสียภาษี (13 หลัก)", "TAX ID (13 DIGITS)"), { inputMode: "numeric" })}
      <label className="flex flex-col gap-1.5">
        <FieldLabel>{t("ที่อยู่", "ADDRESS")}</FieldLabel>
        <textarea value={value.address} onChange={(e) => onChange({ ...value, address: e.target.value })} rows={2} className={cn(kolInput, "py-2.5")} />
      </label>
      <label className="flex flex-col gap-1.5">
        <FieldLabel>{t("ธนาคาร", "BANK")}</FieldLabel>
        <select value={value.bank} onChange={(e) => onChange({ ...value, bank: e.target.value })} className={kolInput}>
          <option value="">—</option>
          {BANKS.map((b) => (
            <option key={b.code} value={b.code}>
              {bankLabel(b.code, lang)} · {b.code}
            </option>
          ))}
        </select>
      </label>
      {f("accountName", t("ชื่อบัญชี", "ACCOUNT NAME"))}
      {f("accountNo", t("เลขที่บัญชี", "ACCOUNT NUMBER"), { inputMode: "numeric" })}
      {f("promptPay", t("พร้อมเพย์ (ไม่บังคับ)", "PROMPTPAY (optional)"), { inputMode: "numeric" })}
      <UploadTile
        kind="bank_book"
        accept="image/*,application/pdf"
        onUploaded={setBankBook}
        onError={setErr}
        className={cn("flex h-12 items-center justify-center border-[1.5px] border-dashed text-[13px] font-semibold", bankBook ? "border-ok text-ok-ink" : "border-edge text-ink")}
      >
        {({ busy }) => (busy ? "…" : bankBook ? t("✓ แนบสำเนาสมุดบัญชีใหม่แล้ว", "✓ New bank book copy attached") : t("+ แนบสำเนาสมุดบัญชีใหม่", "+ Attach new bank book copy"))}
      </UploadTile>
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setErr(null);
            const digits = (x: string | undefined) => (x ?? "").replace(/\D/g, "");
            const bankChanged = !orig || digits(orig.accountNo) !== digits(value.accountNo) || orig.bank !== value.bank;
            if (bankChanged && digits(value.accountNo) && !bankBook)
              return setErr(t("บัญชีใหม่ต้องแนบสำเนาสมุดบัญชีใหม่", "A new account needs a new bank book copy"));
            const r = await savePayee(value, { review: true });
            if (r?.error) return setErr(r.error);
            if (bankBook) {
              const d = await saveDocuments({ bankBook: bankBook.id });
              if (d?.error) return setErr(d.error);
            }
            onSaved();
          })
        }
        className="h-[54px] bg-brand text-[16px] font-bold text-white disabled:opacity-60"
      >
        {pending ? "…" : t("ส่งให้ผู้ก่อตั้งตรวจ", "Send for founder review")}
      </button>
      <span className="text-[12px] leading-normal text-muted">
        {t("ข้อมูลนี้เข้ารหัส เห็นได้เฉพาะคุณและผู้ก่อตั้ง Full House · ทุกครั้งที่เปิดดูจะถูกบันทึก", "Encrypted, visible only to you and the Full House founders · every view is logged")}
      </span>
    </div>
  );
}

/* ───────── documents ───────── */

export function DocReupload({ kind }: { kind: "id_copy" | "bank_book" }) {
  const t = useT();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex shrink-0 flex-col items-end">
      <UploadTile
        kind={kind}
        accept="image/*,application/pdf"
        onError={setErr}
        onUploaded={(f) =>
          start(async () => {
            const r = await saveDocuments(kind === "id_copy" ? { idCopy: f.id } : { bankBook: f.id });
            if (r?.error) setErr(r.error);
            else router.refresh();
          })
        }
        className="font-mono text-[11px] font-semibold text-brand"
      >
        {({ busy }) => (busy || pending ? "…" : t("อัปโหลดใหม่", "RE-UPLOAD"))}
      </UploadTile>
      {err && <span className="text-[11px] text-brand">{err}</span>}
    </div>
  );
}

/* ───────── deletion request ───────── */

export function DeletionRequest() {
  const t = useT();
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending || done}
      onClick={() => {
        if (!window.confirm(t("ขอให้ลบข้อมูลส่วนตัว? Full House จะติดต่อกลับ · ข้อมูลการจ่ายเงินและภาษีต้องเก็บไว้ตามกฎหมาย", "Ask us to delete your personal data? Full House will contact you · payment and tax records are kept as the law requires"))) return;
        start(async () => {
          await requestDeletion();
          setDone(true);
        });
      }}
      className="h-12 border-[1.5px] border-edge bg-white text-[14px] font-semibold text-ink disabled:opacity-60"
    >
      {done ? t("ส่งคำขอแล้ว · Full House จะติดต่อกลับ", "Request sent · Full House will contact you") : pending ? "…" : t("ขอลบข้อมูลส่วนตัว", "Request deletion of my data")}
    </button>
  );
}
