import Link from "next/link";
import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { getT } from "@/lib/i18n/server";
import { findReset } from "./actions";
import { ResetForm } from "./reset-form";

export const metadata = { title: "Set a new password" };

/** Reset password from the emailed link (1 hour, single use). */
export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t } = await getT("th");
  const r = await findReset(token);
  return (
    <div className="flex min-h-dvh flex-col bg-paper lg:items-center lg:justify-center lg:bg-white">
      <div className="flex w-full max-w-[480px] flex-1 flex-col gap-3.5 px-5 pb-8 pt-5 lg:flex-none lg:px-0">
        <div className="flex items-center justify-between">
          <span className="bg-ink px-2.5 py-1.5 font-mono text-[11px] font-semibold text-white">FULL HOUSE</span>
          <LangToggle />
        </div>
        <Logo width="60%" className="mt-1.5 lg:w-[220px]" />
        <div className="mt-auto flex flex-col gap-3 lg:mt-6">
          {r ? (
            <>
              <div className="display text-[44px] leading-[1.05] lg:text-[56px]">{t("ตั้งรหัสผ่านใหม่", "NEW PASSWORD")}</div>
              <div className="font-mono text-[12px] font-medium text-muted">{r.email}</div>
              <ResetForm token={token} />
              <div className="text-[12px] text-muted">{t("อุปกรณ์อื่นจะถูกออกจากระบบ", "You'll be signed out on other devices.")}</div>
            </>
          ) : (
            <>
              <div className="display text-[44px] leading-[1.05] lg:text-[56px]">{t("ลิงก์หมดอายุ", "LINK EXPIRED")}</div>
              <div className="text-[14px] leading-snug text-muted">
                {t("ลิงก์ตั้งรหัสผ่านใช้ได้ 1 ชั่วโมงและใช้ได้ครั้งเดียว", "Reset links work once and last 1 hour.")}
              </div>
              <Link href="/forgot" className="display flex h-[54px] items-center justify-center bg-brand text-[20px] text-white">
                {t("ขอลิงก์ใหม่", "SEND A NEW LINK")}
              </Link>
            </>
          )}
        </div>
        <div className="text-center text-[13px] lg:text-left">
          <Link href="/sign-in" className="font-semibold text-brand">
            {t("← กลับไปหน้าเข้าสู่ระบบ", "← Back to sign in")}
          </Link>
        </div>
      </div>
    </div>
  );
}
