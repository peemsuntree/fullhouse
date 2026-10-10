import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { PasswordForm } from "@/components/auth/password-form";
import { getAuth, homeFor } from "@/server/auth";
import { getT } from "@/lib/i18n/server";
import { oauthEnabled } from "@/server/oauth";

export const metadata = { title: "Sign in" };

/** S1 · MAIN — one sign-in for venue, door and KOL; opens the right app by role. */
export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const u = await getAuth();
  if (u) redirect(homeFor(u));
  const { t } = await getT("th");
  const { error } = await searchParams;
  const oauth = oauthEnabled();
  const roles = [
    [t("ร้าน", "VENUE"), t("เจ้าของ · ผู้จัดการ", "owner · manager"), "Slots, shortlists, invoices"],
    [t("หน้าประตู", "DOOR"), t("รายชื่อคืนนี้", "tonight's list"), "Tonight's guest list"],
    ["KOL · F&F", t("งาน + รายได้", "jobs + pay"), "Jobs, briefs, pay"],
  ];
  const buttons = (
    <>
      {(oauth.line || oauth.google) && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {oauth.line && (
              <a href="/api/auth/line" className="flex h-[52px] items-center justify-center gap-2 bg-line-app text-[15px] font-bold text-white">
                <span className="flex h-5 w-[26px] items-center justify-center bg-white font-mono text-[8px] font-bold text-line-app">LINE</span>LINE
              </a>
            )}
            {oauth.google && (
              <a href="/api/auth/google" className="flex h-[52px] items-center justify-center gap-2 bg-white text-[15px] font-semibold text-ink">
                <span className="flex h-5 w-5 items-center justify-center bg-ink text-[12px] font-bold text-white">G</span>Google
              </a>
            )}
          </div>
          <div className="flex items-center gap-2.5 font-mono text-[11px] font-medium">
            <div className="h-px flex-1 bg-white/50" />
            {t("หรือใช้อีเมล / OR EMAIL", "OR EMAIL")}
            <div className="h-px flex-1 bg-white/50" />
          </div>
        </>
      )}
      {error && <div className="bg-white px-3 py-2 text-[13px] font-semibold text-brand">{error}</div>}
      <PasswordForm tone="onRed" />
    </>
  );
  const signUp = (
    <Link href="/sign-up" className="flex items-center justify-between gap-3 bg-white px-5 py-4 text-ink lg:px-24 lg:py-5">
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-bold">{t("KOL ใหม่? ยังไม่มีบัญชี", "New KOL? No account yet")}</span>
        <span className="text-[12px] text-muted">
          {t("สมัครแล้วรอ Full House อนุมัติ · ทีมร้านเข้าได้ด้วยคำเชิญเท่านั้น", "Apply and wait for Full House approval · venue teams join by invite only")}
        </span>
      </div>
      <span className="display flex h-11 shrink-0 items-center bg-brand px-4 text-[18px] text-white">{t("สมัคร →", "APPLY →")}</span>
    </Link>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* desktop left panel */}
      <div className="hidden flex-col justify-between bg-paper p-14 lg:flex">
        <span className="font-mono text-[12px] font-semibold tracking-[.08em] text-brand">FULL HOUSE</span>
        <Logo width="78%" />
        <div className="grid grid-cols-3 gap-4 border-t-2 border-ink pt-4">
          {roles.map(([a, , c]) => (
            <div key={a}>
              <div className="font-mono text-[11px] font-semibold text-brand">{a}</div>
              <div className="text-[13px] text-muted">{c}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex min-h-dvh flex-col bg-brand text-white">
        <div className="flex flex-1 flex-col gap-3 px-5 pb-6 pt-5 lg:justify-center lg:px-24 lg:py-14">
          <div className="flex justify-end">
            <LangToggle invert />
          </div>
          <Logo white width="70%" className="lg:hidden" />
          <div className="grid grid-cols-3 gap-px border border-white/35 bg-white/35 lg:hidden">
            {roles.map(([a, b]) => (
              <div key={a} className="bg-brand px-2.5 py-2">
                <div className="font-mono text-[10px] font-semibold">{a}</div>
                <div className="text-[11px] leading-snug">{b}</div>
              </div>
            ))}
          </div>
          <div className="hidden lg:mt-auto lg:block">
            <div className="display text-[64px] leading-[1.1]">SIGN IN</div>
            <div className="mb-1.5 text-[15px]">{t("เข้าสู่ระบบ · เราจะเปิดแอปร้าน รายชื่อหน้าประตู หรือแอป KOL ให้คุณ", "We'll open your venue, door list or KOL app.")}</div>
          </div>
          <div className="mt-auto flex flex-col gap-3 lg:mt-0">{buttons}</div>
        </div>
        {signUp}
      </div>
    </div>
  );
}
