import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { joinApplications, people, users } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { signOut } from "@/server/actions/auth";
import { getT } from "@/lib/i18n/server";
import { bkkToday, fmtNight, fmtTime } from "@/lib/time";
import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { ApplyForm } from "@/components/kol/apply-form";
import { KolTop } from "@/components/kol/ui";
import { cn } from "@/lib/cn";

export const metadata = { title: "Apply" };

/** K0 · Apply to join → In review → Approved (→ K1) · Declined → re-apply date. */
export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const u = await requireUser({ roles: ["kol"], active: false });
  const { t, lang } = await getT("th");
  const { edit } = await searchParams;

  /* ── approved (K0-ok) ── */
  if (u.status === "active") {
    if (!u.personId) redirect("/kol");
    const data = await withAuth(async (tx) => {
      const [p] = await tx
        .select({ nickname: people.nickname, onboarding: people.onboardingStatus, pic: people.picUserId })
        .from(people)
        .where(eq(people.id, u.personId!));
      const [pic] = p?.pic ? await tx.select({ name: users.name }).from(users).where(eq(users.id, p.pic)) : [];
      const [a] = await tx
        .select({ decidedAt: joinApplications.decidedAt })
        .from(joinApplications)
        .where(eq(joinApplications.userId, u.id))
        .orderBy(desc(joinApplications.createdAt))
        .limit(1);
      return { p, pic, a };
    });
    if (data.p?.onboarding === "complete") redirect("/kol");
    const decided = data.a?.decidedAt ? fmtNight(bkkToday(data.a.decidedAt), lang, { dow: false }) : null;
    return (
      <div className="flex min-h-dvh flex-col gap-4 bg-brand px-5 py-8 text-white">
        <div className="flex items-start justify-between">
          <Logo white width={120} />
          <LangToggle invert />
        </div>
        <span className="mt-auto font-mono text-[11px] font-medium">
          {t("อนุมัติโดย FULL HOUSE", "APPROVED BY FULL HOUSE")}
          {decided ? ` · ${decided}` : ""}
        </span>
        <span className="display text-[84px] leading-[0.92]">
          YOU&apos;RE
          <br />
          IN.
        </span>
        <span className="text-[15px] leading-normal">
          {t(
            `ยินดีต้อนรับ ${data.p?.nickname ?? u.name} · อีกขั้นเดียว: กรอกข้อมูลรับเงิน อัปโหลดเอกสาร และยอมรับ KOL Notice ก่อนรับงานแรก`,
            `Welcome ${data.p?.nickname ?? u.name} · one more step: add payment details, upload documents and accept the KOL Notice before your first job`,
          )}
        </span>
        {data.pic && (
          <div className="flex justify-between bg-white/15 px-3.5 py-3 font-mono text-[12px] font-medium">
            <span>{t("PIC ของคุณ", "YOUR PIC")}</span>
            <b>{data.pic.name}</b>
          </div>
        )}
        <Link href="/kol/onboarding" className="mt-2 flex h-14 items-center justify-center bg-white text-[17px] font-bold text-brand">
          {t("เริ่ม onboarding →", "Start onboarding →")}
        </Link>
        <Link href="/kol/nights" className="text-center text-[12px] underline-offset-2 hover:underline">
          {t("หรือดูคืนที่เปิดรับก่อน · สมัครได้หลัง onboarding เสร็จ", "Or look at open nights first · apply once onboarding is done")}
        </Link>
      </div>
    );
  }

  const [app] = await withAuth((tx) =>
    tx
      .select({
        id: joinApplications.id,
        igHandle: joinApplications.igHandle,
        nickname: joinApplications.nickname,
        type: joinApplications.type,
        subtype: joinApplications.subtype,
        followers: joinApplications.followers,
        age: joinApplications.age,
        area: joinApplications.area,
        nightsPreferred: joinApplications.nightsPreferred,
        tiktok: joinApplications.tiktok,
        pastWork: joinApplications.pastWork,
        referral: joinApplications.referral,
        phone: joinApplications.phone,
        igScreenshotFileId: joinApplications.igScreenshotFileId,
        photoFileIds: joinApplications.photoFileIds,
        status: joinApplications.status,
        reapplyAfter: joinApplications.reapplyAfter,
        createdAt: joinApplications.createdAt,
        updatedAt: joinApplications.updatedAt,
      })
      .from(joinApplications)
      .where(eq(joinApplications.userId, u.id))
      .orderBy(desc(joinApplications.createdAt))
      .limit(1),
  );
  const today = bkkToday();
  const signOutRow = (
    <form action={signOut} className="flex justify-center pb-6">
      <button className="font-mono text-[11px] font-medium text-muted hover:text-ink">{t("ออกจากระบบ · SIGN OUT", "SIGN OUT")}</button>
    </form>
  );

  /* ── in review (K0-wait) ── */
  const inReview = app && (app.status === "pending" || app.status === "held");
  if (inReview && edit !== "1") {
    const sent = app.updatedAt ?? app.createdAt;
    const sentLabel = `${fmtNight(bkkToday(sent), lang, { dow: false })} ${fmtTime(sent)}`;
    const held = app.status === "held";
    const steps = [
      { n: "1", l: t("ส่งใบสมัครแล้ว", "Application sent"), sub: sentLabel, state: "done" },
      {
        n: "2",
        l: t("ตรวจซ้ำและความปลอดภัย", "Duplicate and safety check"),
        sub: held ? t("กำลังตรวจสอบเพิ่มเติม", "Extra checks in progress") : t("IG · เบอร์ · อีเมล · ผ่านแล้ว", "IG · phone · email · passed"),
        state: held ? "now" : "done",
      },
      { n: "3", l: t("ทีมคัดเลือกกำลังดู", "Team is reviewing"), sub: t("รูป · ผู้ติดตาม · ความเหมาะกับร้าน", "Photos · followers · venue fit"), state: held ? "next" : "now" },
      { n: "4", l: t("ผลการพิจารณา", "Decision"), sub: t("อนุมัติ → onboarding รับเงิน", "Approved → payment onboarding"), state: "next" },
    ];
    const photos = app.photoFileIds?.length ?? 0;
    return (
      <div className="flex min-h-dvh flex-col gap-3.5 px-4 pt-4">
        <KolTop right={<LangToggle />} />
        <div className="mt-2.5 flex flex-col gap-2.5 bg-ink p-5 text-white">
          <span className="font-mono text-[11px] font-medium text-[#C9C0BC]">
            {t("ส่งใบสมัคร", "SENT")} {sentLabel}
          </span>
          <span className="display text-[60px] leading-none">
            {t("กำลัง", "IN")}
            <br />
            {t("ตรวจสอบ", "REVIEW")}
          </span>
          <span className="text-[14px] leading-normal text-[#C9C0BC]">
            {t(
              "ทีม Full House กำลังดูโปรไฟล์ของคุณ · ปกติไม่เกิน 3 วัน · เราจะแจ้งทางอีเมลและ LINE",
              "The Full House team is looking at your profile · usually within 3 days · we'll tell you by email and LINE",
            )}
          </span>
        </div>
        <div className="flex flex-col">
          {steps.map((s) => (
            <div key={s.n} className="flex items-center gap-3 border-b border-line py-2.5">
              <span
                className={cn(
                  "flex h-[26px] w-[26px] shrink-0 items-center justify-center font-mono text-[12px] font-semibold",
                  s.state === "done" ? "bg-ink text-white" : s.state === "now" ? "bg-brand text-white" : "bg-line text-muted",
                )}
              >
                {s.n}
              </span>
              <div className="flex flex-col">
                <span className={cn("text-[14px] font-semibold", s.state === "now" ? "text-brand" : s.state === "next" ? "text-faint" : "text-ink")}>{s.l}</span>
                <span className="text-[12px] text-muted">{s.sub}</span>
              </div>
            </div>
          ))}
        </div>
        <Link href="/kol/apply?edit=1" className="flex items-center justify-between border border-line bg-white px-3.5 py-3">
          <div className="flex min-w-0 flex-col">
            <span className="text-[14px] font-semibold">{t("ใบสมัครของคุณ", "Your application")}</span>
            <span className="truncate font-mono text-[11px] font-medium text-muted">
              @{app.igHandle} · IG screenshot + {photos} {t("รูป", "photos")}
              {app.type ? ` · ${app.type}` : ""}
            </span>
          </div>
          <span className="shrink-0 font-mono text-[11px] font-semibold text-brand">{t("แก้ไข", "EDIT")}</span>
        </Link>
        <div className="text-[12px] leading-normal text-muted">
          {t("ระหว่างรอ คุณยังรับงาน ดูร้าน หรือสมัครคืนไม่ได้", "While you wait you can't take jobs, browse venues or apply to nights")}
        </div>
        <div className="mt-auto">{signOutRow}</div>
      </div>
    );
  }

  /* ── declined / waitlisted ── */
  const declinedLocked = app?.status === "declined" && app.reapplyAfter && app.reapplyAfter > today;
  if (app && (declinedLocked || app.status === "waitlisted")) {
    const waitlisted = app.status === "waitlisted";
    return (
      <div className="flex min-h-dvh flex-col gap-3.5 px-4 pt-4">
        <KolTop right={<LangToggle />} />
        <div className="mt-2.5 flex flex-col gap-2.5 border-t-4 border-ink bg-white p-5">
          <span className="font-mono text-[11px] font-medium text-muted">{t("ผลการพิจารณา", "DECISION")}</span>
          <span className="display text-[48px] leading-none">{t("ขอบคุณ", "THANK YOU")}</span>
          <span className="text-[14px] leading-normal text-body2">
            {waitlisted
              ? t(
                  "เราเก็บโปรไฟล์ของคุณไว้ในรายชื่อสำรอง · จะติดต่อกลับเมื่อมีงานที่เหมาะกับคุณ",
                  "We've kept your profile on our reserve list · we'll be in touch when a night fits you",
                )
              : t("ตอนนี้ยังไม่ใช่จังหวะที่เหมาะ — ขอบคุณที่สนใจ Full House", "It's not the right fit just now — thank you for your interest in Full House")}
          </span>
          {!waitlisted && app.reapplyAfter && (
            <div className="flex justify-between bg-paper px-3.5 py-3 font-mono text-[12px] font-medium">
              <span>{t("สมัครใหม่ได้ตั้งแต่", "YOU CAN RE-APPLY FROM")}</span>
              <b>{fmtNight(app.reapplyAfter, lang, { year: true })}</b>
            </div>
          )}
        </div>
        <div className="mt-auto">{signOutRow}</div>
      </div>
    );
  }

  /* ── the form (new, editing, or re-applying) ── */
  const editing = !!inReview;
  const initial = {
    nickname: app?.nickname ?? (u.name.includes("@") || u.name === u.email.split("@")[0].slice(0, 40) ? "" : u.name),
    igHandle: app?.igHandle ? `@${app.igHandle}` : "",
    followers: app?.followers ? String(app.followers) : "",
    tiktok: app?.tiktok ?? "",
    type: app?.type ?? "",
    subtype: app?.subtype ?? "",
    age: app?.age ? String(app.age) : "",
    phone: app?.phone ?? "",
    area: app?.area ?? "",
    nightsPreferred: app?.nightsPreferred ?? "",
    pastWork: app?.pastWork ?? "",
    referral: app?.referral ?? "",
    igShot: editing && app?.igScreenshotFileId ? { id: app.igScreenshotFileId, url: fileUrl(app.igScreenshotFileId), name: t("ภาพหน้าจอ IG", "IG screenshot") } : null,
    photos: editing ? (app?.photoFileIds ?? []).map((id) => ({ id, url: fileUrl(id) })) : [],
    hasIdNumber: editing,
    editing,
  };
  return (
    <ApplyForm
      initial={initial}
      footer={
        editing ? (
          <div className="flex justify-center pt-4">
            <Link href="/kol/apply" className="font-mono text-[11px] font-semibold text-muted">
              {t("← ยกเลิกการแก้ไข", "← Cancel editing")}
            </Link>
          </div>
        ) : (
          <div className="pt-4">{signOutRow}</div>
        )
      }
    />
  );
}
