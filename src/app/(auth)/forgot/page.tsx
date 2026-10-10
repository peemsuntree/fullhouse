import Link from "next/link";
import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { getT } from "@/lib/i18n/server";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Forgot password" };

/** Forgot password — styled like the staff sign-in. */
export default async function ForgotPage() {
  const { t } = await getT("th");
  return (
    <div className="flex min-h-dvh flex-col bg-paper lg:items-center lg:justify-center lg:bg-white">
      <div className="flex w-full max-w-[480px] flex-1 flex-col gap-3.5 px-5 pb-8 pt-5 lg:flex-none lg:px-0">
        <div className="flex items-center justify-between">
          <span className="bg-ink px-2.5 py-1.5 font-mono text-[11px] font-semibold text-white">FULL HOUSE</span>
          <LangToggle />
        </div>
        <Logo width="60%" className="mt-1.5 lg:w-[220px]" />
        <div className="mt-auto flex flex-col gap-3 lg:mt-6">
          <div className="display text-[44px] leading-[1.05] lg:text-[56px]">{t("ลืมรหัสผ่าน", "FORGOT PASSWORD")}</div>
          <div className="text-[14px] leading-snug text-muted">
            {t("ใส่อีเมลที่ใช้เข้าสู่ระบบ เราจะส่งลิงก์ตั้งรหัสผ่านใหม่ให้", "Enter the email you sign in with and we'll send you a link to set a new password.")}
          </div>
          <ForgotForm />
        </div>
        <div className="text-center text-[13px] text-muted lg:text-left">
          <Link href="/sign-in" className="font-semibold text-brand">
            {t("← กลับไปหน้าเข้าสู่ระบบ", "← Back to sign in")}
          </Link>
          {" · "}
          <Link href="/staff/sign-in" className="font-semibold text-muted">
            {t("ทีม Full House", "Full House staff")}
          </Link>
        </div>
      </div>
    </div>
  );
}
