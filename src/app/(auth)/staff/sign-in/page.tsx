import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { PasswordForm } from "@/components/auth/password-form";
import { getAuth, homeFor } from "@/server/auth";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Staff sign in" };

/** S1 · STAFF — PIC + founder, email + password only, invite only. */
export default async function StaffSignIn() {
  const u = await getAuth();
  if (u) redirect(homeFor(u));
  const { t } = await getT("th");
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="hidden flex-col justify-between bg-brand p-14 text-white lg:flex">
        <span className="font-mono text-[12px] font-semibold tracking-[.08em]">FULL HOUSE · TEAM</span>
        <Logo white width="78%" />
        <div className="grid grid-cols-2 gap-4 border-t border-white/60 pt-4">
          <div>
            <div className="font-mono text-[11px] font-semibold">PIC</div>
            <div className="text-[13px]">Confirm queue, check-in, shortlists, roster, KPI</div>
          </div>
          <div>
            <div className="font-mono text-[11px] font-semibold">FOUNDER</div>
            <div className="text-[13px]">Everything, plus billing, pay run, tax, settings</div>
          </div>
        </div>
      </div>
      <div className="flex min-h-dvh flex-col gap-3.5 bg-paper px-5 pb-8 pt-5 lg:justify-center lg:bg-white lg:px-24">
        <div className="flex items-center justify-between">
          <span className="bg-ink px-2.5 py-1.5 font-mono text-[11px] font-semibold text-white">
            <span className="lg:hidden">FULL HOUSE TEAM</span>
            <span className="hidden lg:inline">INVITE ONLY</span>
          </span>
          <LangToggle />
        </div>
        <Logo width="70%" className="mt-1.5 lg:hidden" />
        <div className="grid grid-cols-2 gap-px border border-line bg-line lg:hidden">
          <div className="bg-white px-3 py-2.5">
            <div className="font-mono text-[10px] font-semibold text-brand">PIC</div>
            <div className="text-[12px] text-muted">{t("ยืนยัน picks · เช็คอิน · KPI", "Confirm picks · check-in · KPI")}</div>
          </div>
          <div className="bg-white px-3 py-2.5">
            <div className="font-mono text-[10px] font-semibold text-brand">FOUNDER</div>
            <div className="text-[12px] text-muted">Admin · billing · pay run</div>
          </div>
        </div>
        <div className="mt-auto flex flex-col gap-3 lg:mt-0">
          <div className="display text-[44px] leading-[1.1] lg:text-[64px]">STAFF SIGN IN</div>
          <div className="hidden text-[15px] text-muted lg:block">PIC and founder. Opens your role — founders with PIC nights switch from the nav.</div>
          <PasswordForm staff tone="onWhite" />
        </div>
        <div className="text-center text-[12px] leading-relaxed text-muted lg:mt-auto lg:text-left lg:text-[13px]">
          {t("เชิญเท่านั้น · ทุกการเข้าสู่ระบบถูกบันทึก", "Invite only · every sign-in is logged")} ·{" "}
          <Link href="/sign-in" className="font-semibold text-brand">
            {t("ร้าน หน้าประตู หรือ KOL? เข้าที่นี่", "Venue, door or KOL? Main sign-in")}
          </Link>
        </div>
      </div>
    </div>
  );
}
