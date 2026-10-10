import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { files, payees, people, personPhotos } from "@/db/schema";
import { withSystem } from "@/db";
import { requireUser, withAuth } from "@/server/auth";
import { decrypt } from "@/server/crypto";
import { fileUrl } from "@/server/files";
import { signOut } from "@/server/actions/auth";
import { getT } from "@/lib/i18n/server";
import { bkkToday, fmtNight, fmtTime } from "@/lib/time";
import { followersShort } from "@/lib/money";
import { LangToggle } from "@/components/ui/client";
import { SectionTitle } from "@/components/kol/ui";
import { PageHeader } from "@/components/shell/page-header";
import { NoticeAccept } from "@/components/kol/notice";
import { DeletionRequest, DocReupload, PayeePanel, PhotosStrip, ProfileEdit, type MaskedRow } from "@/components/kol/profile-panels";
import { noticeState } from "../../_lib/data";
import Link from "next/link";

export const metadata = { title: "Profile" };

/** Mask a legal name: "ธนา วงศ์สุวรรณ" → "ธนา ว." */
function maskName(n: string | null) {
  if (!n) return "—";
  const [first, ...rest] = n.trim().split(/\s+/);
  const initial = [...rest.join("").replace(/[^\p{L}]/gu, "")][0];
  return initial ? `${first} ${initial}.` : first;
}

/** K7 · Profile and payment details. */
export default async function ProfilePage() {
  const u = await requireUser({ roles: ["kol"] });
  const { t, lang } = await getT("th");
  const pid = u.personId;
  const d = await withAuth(async (tx) => {
    if (!pid) return null;
    const [p] = await tx
      .select({
        nickname: people.nickname,
        igHandle: people.igHandle,
        type: people.type,
        subtype: people.subtype,
        followers: people.followers,
        gender: people.gender,
        birthYear: people.birthYear,
        phone: people.phone,
        email: people.email,
        area: people.area,
        tiktok: people.tiktok,
        verified20: people.verified20,
        onboarding: people.onboardingStatus,
      })
      .from(people)
      .where(eq(people.id, pid));
    const photos = await tx
      .select({ fileId: personPhotos.fileId })
      .from(personPhotos)
      .where(and(eq(personPhotos.personId, pid), isNull(personPhotos.deletedAt)))
      .orderBy(asc(personPhotos.position));
    const [y] = await tx
      .select({
        payeeType: payees.payeeType,
        legalNameEnc: payees.legalNameEnc,
        taxIdEnc: payees.taxIdEnc,
        bank: payees.bank,
        accountLast4: payees.accountLast4,
        promptPayLast4: payees.promptPayLast4,
        idCopy: payees.idCopyFileId,
        bankBook: payees.bankBookFileId,
        needsReview: payees.needsReview,
        reviewedAt: payees.reviewedAt,
      })
      .from(payees)
      .where(eq(payees.personId, pid));
    const notice = await noticeState(tx, pid);
    return { p, photos, y, notice };
  });
  if (!d?.p) return <div className="p-4 text-[14px]">{t("บัญชีนี้ยังไม่ได้เชื่อมกับโปรไฟล์", "This account isn't linked to a profile yet")}</div>;
  const { p, y } = d;

  const docIds = [y?.idCopy, y?.bankBook].filter((x): x is string => !!x);
  const meta = docIds.length
    ? await withSystem({ userId: u.id }, (tx) => tx.select({ id: files.id, at: files.createdAt }).from(files).where(inArray(files.id, docIds)))
    : [];

  // Masked on the server; the full details are decrypted only when the KOL taps "แสดง" (logged).
  const taxId = decrypt(y?.taxIdEnc);
  const masked: MaskedRow[] = [
    { l: t("ผู้รับเงิน", "Payee"), v: y ? (y.payeeType === "company" ? t("บริษัท", "Company") : t("บุคคลธรรมดา", "Individual")) : "—" },
    { l: t("ชื่อตามบัตร", "Legal name"), v: maskName(decrypt(y?.legalNameEnc)) },
    { l: t("เลขผู้เสียภาษี", "Tax ID"), v: taxId ? `•••• •••• ••${taxId.slice(-2)}` : "—" },
    { l: t("บัญชี", "Account"), v: y?.accountLast4 ? `${y.bank ?? ""} •••${y.accountLast4}` : "—" },
    { l: t("พร้อมเพย์", "PromptPay"), v: y?.promptPayLast4 ? `••• ${y.promptPayLast4}` : "—" },
  ];
  const docRow = (id: string | null | undefined, l: string, kind: "id_copy" | "bank_book") => {
    const m = meta.find((x) => x.id === id);
    const v = m
      ? `${t("อัปโหลด", "Uploaded")} ${fmtNight(bkkToday(m.at), lang, { dow: false, year: true })}${y?.reviewedAt && y.reviewedAt > m.at && !y.needsReview ? t(" · ตรวจแล้ว ✓", " · checked ✓") : ""}`
      : t("ยังไม่มี", "Not uploaded");
    return { l, v, kind, missing: !m };
  };
  const docs = [docRow(y?.idCopy, t("สำเนาบัตรประชาชน", "ID card copy"), "id_copy"), docRow(y?.bankBook, t("สำเนาหน้าสมุดบัญชี", "Bank book copy"), "bank_book")];
  const consentAt = (k: string) => d.notice.rows.filter((r) => r.kind === k).sort((a, b) => +b.at - +a.at)[0]?.at;
  const when = (at?: Date) => (at ? `${t("ยอมรับ", "Accepted")} ${fmtNight(bkkToday(at), lang, { dow: false, year: true })} ${fmtTime(at)}` : t("ยังไม่ได้ยอมรับ", "Not accepted"));
  const noticeAt = d.notice.rows.filter((r) => r.kind === "kol_notice" && r.version === d.notice.version)[0]?.at;

  return (
    <div className="flex flex-col gap-3.5 px-4 pt-4">
      <div className="flex items-center justify-end gap-2 lg:hidden">
        <Link href="/account/line" className="border border-line-app px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#06A045]">
          LINE
        </Link>
        <LangToggle />
      </div>
      <PhotosStrip photos={d.photos.map((x) => ({ id: x.fileId, url: fileUrl(x.fileId) }))} />
      <PageHeader
        className="lg:-order-1"
        title={<span className="block truncate">{p.nickname}</span>}
        sub={
          <span className="font-mono text-[12px] font-medium">
            {[`@${p.igHandle}`, p.type, p.subtype, p.followers ? `${followersShort(p.followers)} followers` : null].filter(Boolean).join(" · ")}
          </span>
        }
        right={
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 lg:flex">
              <Link href="/account/line" className="border border-line-app px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#06A045]">
                LINE
              </Link>
              <LangToggle />
            </div>
            <ProfileEdit
              initial={{
                nickname: p.nickname,
                gender: p.gender ?? "",
                birthYear: p.birthYear ? String(p.birthYear) : "",
                phone: p.phone ?? "",
                email: p.email ?? "",
                area: p.area ?? "",
                tiktok: p.tiktok ?? "",
              }}
            />
          </div>
        }
      />
      {p.onboarding !== "complete" && (
        <Link href="/kol/onboarding" className="flex items-center justify-between bg-brand px-3.5 py-3 text-[13px] font-semibold text-white">
          {t("ทำ onboarding ให้เสร็จ", "Finish onboarding")} <span className="font-mono">→</span>
        </Link>
      )}

      <div className="flex flex-col gap-1.5">
        <SectionTitle size={20}>{t("ข้อมูลรับเงิน", "PAYMENT DETAILS")}</SectionTitle>
        <PayeePanel masked={masked} hasPayee={!!(y?.legalNameEnc || y?.accountLast4)} needsReview={!!y?.needsReview} />
      </div>

      <div className="flex flex-col gap-1.5">
        <SectionTitle size={20}>{t("เอกสาร", "DOCUMENTS")}</SectionTitle>
        <div className="border border-line bg-white">
          {docs.map((x) => (
            <div key={x.kind} className="flex items-center justify-between gap-2.5 border-b border-hair px-3.5 py-3 last:border-b-0">
              <div className="flex flex-col gap-0.5">
                <span className="text-[14px] font-semibold">{x.l}</span>
                <span className={x.missing ? "font-mono text-[11px] font-medium text-brand" : "font-mono text-[11px] font-medium text-muted"}>{x.v}</span>
              </div>
              <DocReupload kind={x.kind as "id_copy" | "bank_book"} />
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <SectionTitle size={20}>{t("ความยินยอม", "CONSENT")}</SectionTitle>
        <div className="border border-line bg-white">
          {[
            { l: "PDPA", v: when(consentAt("pdpa")), ok: !!consentAt("pdpa") },
            { l: t("แชร์รูปให้ร้าน", "Photo sharing with venues"), v: when(consentAt("photo_sharing")), ok: !!consentAt("photo_sharing") },
          ].map((c) => (
            <div key={c.l} className="flex items-center justify-between gap-2.5 border-b border-hair px-3.5 py-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[14px] font-semibold">{c.l}</span>
                <span className="font-mono text-[11px] font-medium text-muted">{c.v}</span>
              </div>
              <span className={c.ok ? "text-[13px] font-bold text-ok-ink" : "text-[13px] font-bold text-brand"}>{c.ok ? "✓" : "—"}</span>
            </div>
          ))}
          <div className="flex items-center justify-between gap-2.5 border-b border-hair px-3.5 py-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[14px] font-semibold">KOL Notice v{d.notice.version}</span>
              <span className="font-mono text-[11px] font-medium text-muted">
                {d.notice.accepted ? when(noticeAt) : d.notice.hadOlder ? t("ฉบับใหม่ · จ่ายหลังจบแต่ละคืน", "New version · paid after each night") : t("ยังไม่ได้ยอมรับ", "Not accepted")}
              </span>
            </div>
            {d.notice.accepted ? (
              <span className="text-[13px] font-bold text-ok-ink">✓</span>
            ) : (
              <NoticeAccept version={d.notice.version} label={t("อ่านและยอมรับ", "Read and accept")} className="text-[13px] font-bold text-brand" />
            )}
          </div>
          <div className="flex items-center justify-between gap-2.5 px-3.5 py-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[14px] font-semibold">{t("ยืนยันอายุ 20+", "Age 20+ confirmed")}</span>
              <span className="font-mono text-[11px] font-medium text-muted">{p.verified20 ? t("ตรวจแล้วโดย Full House", "Checked by Full House") : t("ยังไม่ยืนยัน", "Not confirmed")}</span>
            </div>
            <span className={p.verified20 ? "text-[13px] font-bold text-ok-ink" : "text-[13px] font-bold text-brand"}>{p.verified20 ? "✓" : "—"}</span>
          </div>
        </div>
      </div>

      <DeletionRequest />
      <form action={signOut}>
        <button className="h-12 w-full bg-ink text-[14px] font-semibold text-white">{t("ออกจากระบบ", "Sign out")}</button>
      </form>
      <div className="pb-2 text-center font-mono text-[10px] font-medium text-faint">{u.email}</div>
    </div>
  );
}
