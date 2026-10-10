import { redirect } from "next/navigation";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { files, payees, people, personPhotos } from "@/db/schema";
import { withSystem } from "@/db";
import { logSensitiveView, requireUser, withAuth } from "@/server/auth";
import { decrypt } from "@/server/crypto";
import { fileUrl } from "@/server/files";
import { getT } from "@/lib/i18n/server";
import { LangToggle } from "@/components/ui/client";
import { Onboarding, type OnboardingData } from "@/components/kol/onboarding";
import { KolTop, ONBOARDING_STEPS, StepsBar } from "@/components/kol/ui";
import { noticeState } from "../_lib/data";

export const metadata = { title: "Onboarding" };

/** K1 · Onboarding — 6 steps, each saved as you go (pre-filled when Full House created the profile). */
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const u = await requireUser({ roles: ["kol"] });
  if (!u.personId) redirect("/kol");
  const pid = u.personId;
  const { lang } = await getT("th");
  const sp = await searchParams;

  const base = await withAuth(async (tx) => {
    const [p] = await tx
      .select({
        nickname: people.nickname,
        igHandle: people.igHandle,
        gender: people.gender,
        birthYear: people.birthYear,
        phone: people.phone,
        email: people.email,
        area: people.area,
        tiktok: people.tiktok,
        verified20: people.verified20,
        status: people.onboardingStatus,
        reached: people.onboardingStep,
      })
      .from(people)
      .where(eq(people.id, pid));
    return p;
  });
  if (!base) redirect("/kol");
  if (base.status === "complete" && !sp.step) redirect("/kol/profile");
  const reached = base.status === "complete" ? 6 : Math.max(1, Math.min(6, base.reached));
  const step = Math.max(1, Math.min(reached, Number(sp.step) || reached));

  const extra = await withAuth(async (tx) => {
    const photos =
      step === 2
        ? await tx
            .select({ fileId: personPhotos.fileId })
            .from(personPhotos)
            .where(and(eq(personPhotos.personId, pid), isNull(personPhotos.deletedAt)))
            .orderBy(asc(personPhotos.position))
        : [];
    const [y] = await tx
      .select({
        payeeType: payees.payeeType,
        legalNameEnc: payees.legalNameEnc,
        taxIdEnc: payees.taxIdEnc,
        addressEnc: payees.addressEnc,
        bank: payees.bank,
        accountNameEnc: payees.accountNameEnc,
        accountNoEnc: payees.accountNoEnc,
        accountLast4: payees.accountLast4,
        promptPayEnc: payees.promptPayEnc,
        phoneEnc: payees.phoneEnc,
        idCopy: payees.idCopyFileId,
        bankBook: payees.bankBookFileId,
      })
      .from(payees)
      .where(eq(payees.personId, pid));
    // Step 3 shows the decrypted details for checking — that's a view, so log it.
    const hasDetails = !!(y?.legalNameEnc || y?.taxIdEnc || y?.accountNoEnc);
    if (step === 3 && hasDetails) await logSensitiveView(tx, u.id, pid, "view_payee");
    const notice = step === 6 ? await noticeState(tx, pid) : null;
    return { photos, y, hasDetails, notice };
  });

  const docIds = [extra.y?.idCopy, extra.y?.bankBook].filter((x): x is string => !!x);
  const meta =
    step === 4 && docIds.length
      ? await withSystem({ userId: u.id }, (tx) =>
          tx.select({ id: files.id, name: files.originalName, size: files.size, mime: files.mime }).from(files).where(inArray(files.id, docIds)),
        )
      : [];
  const doc = (id: string | null | undefined) => {
    if (!id) return null;
    const m = meta.find((x) => x.id === id);
    return { id, url: fileUrl(id), name: m?.name ?? null, size: m?.size ?? null, pdf: m?.mime === "application/pdf" };
  };
  const y = extra.y;
  const data: OnboardingData = {
    step,
    profile: {
      igHandle: base.igHandle,
      nickname: base.nickname,
      gender: base.gender ?? "",
      birthYear: base.birthYear ? String(base.birthYear) : "",
      phone: base.phone ?? "",
      email: base.email ?? "",
      area: base.area ?? "",
      tiktok: base.tiktok ?? "",
    },
    photos: extra.photos.map((p) => ({ id: p.fileId, url: fileUrl(p.fileId) })),
    payee:
      step === 3 && y
        ? {
            payeeType: y.payeeType,
            legalName: decrypt(y.legalNameEnc) ?? "",
            taxId: decrypt(y.taxIdEnc) ?? "",
            address: decrypt(y.addressEnc) ?? "",
            bank: y.bank ?? "",
            accountName: decrypt(y.accountNameEnc) ?? "",
            accountNo: decrypt(y.accountNoEnc) ?? "",
            promptPay: decrypt(y.promptPayEnc) ?? "",
            phone: decrypt(y.phoneEnc) ?? base.phone ?? "",
          }
        : null,
    prefilled: extra.hasDetails && base.status !== "complete" && base.reached <= 3,
    docs: { idCopy: doc(y?.idCopy), bankBook: doc(y?.bankBook), bank: y?.bank ?? null, last4: y?.accountLast4 ?? null },
    verified20: base.verified20,
    noticeVersion: extra.notice?.version ?? "",
    consents: {
      pdpa: !!extra.notice?.rows.some((r) => r.kind === "pdpa"),
      photos: !!extra.notice?.rows.some((r) => r.kind === "photo_sharing"),
      notice: !!extra.notice?.accepted,
    },
  };

  return (
    <div className="flex flex-col gap-3.5 px-4 pb-36 pt-4">
      <KolTop
        right={
          <div className="flex items-center gap-2.5">
            <LangToggle />
            <span className="font-mono text-[12px] font-semibold">
              {step} / 6
            </span>
          </div>
        }
      />
      <StepsBar
        current={step}
        reached={reached}
        labels={ONBOARDING_STEPS.map(([th, en]) => (lang === "th" ? th : en))}
        hrefFor={(n) => `/kol/onboarding?step=${n}`}
      />
      <Onboarding key={step} data={data} />
    </div>
  );
}
