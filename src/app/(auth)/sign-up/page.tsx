import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { LineButton } from "@/components/auth/line-button";
import { getAuth, homeFor } from "@/server/auth";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Sign up" };

/** KOL self sign-up (S1 → K0), LINE only. Accounts start pending; the app opens after a founder approves. */
export default async function SignUp({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const u = await getAuth();
  if (u) redirect(homeFor(u));
  const { t } = await getT("th");
  const { error } = await searchParams;
  const steps = [
    ["1", t("สร้างบัญชี", "Create account"), t("ด้วย LINE", "With LINE")],
    ["2", t("กรอกใบสมัคร", "Apply"), t("ภาพหน้าจอ IG + รูป 3 รูป", "IG screenshot + 3 photos")],
    ["3", t("รออนุมัติ", "Approval"), t("ปกติไม่เกิน 3 วัน", "Usually within 3 days")],
  ];
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="hidden flex-col justify-between bg-paper p-14 lg:flex">
        <span className="font-mono text-[12px] font-semibold tracking-[.08em] text-brand">FULL HOUSE · KOL</span>
        <Logo width="78%" />
        <div className="grid grid-cols-3 gap-4 border-t-2 border-ink pt-4">
          {steps.map(([n, a, b]) => (
            <div key={n}>
              <div className="font-mono text-[11px] font-semibold text-brand">
                {n} · {a}
              </div>
              <div className="text-[13px] text-muted">{b}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex min-h-dvh flex-col bg-brand text-white">
        <div className="flex flex-1 flex-col gap-3 px-5 pb-6 pt-5 lg:justify-center lg:px-24 lg:py-14">
          <div className="flex items-center justify-between">
            <span className="border border-white/70 px-2 py-1 font-mono text-[10px] font-semibold">KOL · F&amp;F</span>
            <LangToggle invert />
          </div>
          <Logo white width="62%" className="lg:hidden" />
          <div className="display text-[44px] leading-[1.05] lg:text-[64px]">{t("สมัครเป็น KOL", "JOIN AS A KOL")}</div>
          <div className="grid grid-cols-3 gap-px border border-white/35 bg-white/35 lg:hidden">
            {steps.map(([n, a, b]) => (
              <div key={n} className="bg-brand px-2.5 py-2">
                <div className="font-mono text-[10px] font-semibold">
                  {n} · {a}
                </div>
                <div className="text-[11px] leading-snug">{b}</div>
              </div>
            ))}
          </div>
          <div className="mt-auto flex flex-col gap-3 lg:mt-2">
            {error && <div className="bg-white px-3 py-2 text-[13px] font-semibold text-brand">{error}</div>}
            <LineButton label={t("สมัครด้วย LINE", "Continue with LINE")} />
          </div>
        </div>
        <Link href="/sign-in" className="flex items-center justify-between gap-3 bg-white px-5 py-4 text-ink lg:px-24 lg:py-5">
          <span className="text-[15px] font-bold">{t("มีบัญชีแล้ว?", "Already have an account?")}</span>
          <span className="display flex h-11 shrink-0 items-center bg-brand px-4 text-[18px] text-white">{t("เข้าสู่ระบบ →", "SIGN IN →")}</span>
        </Link>
      </div>
    </div>
  );
}
