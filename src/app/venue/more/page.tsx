import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { getT } from "@/lib/i18n/server";
import { signOut } from "@/server/actions/auth";
import { requireVenueManager } from "../_lib/data";

export const metadata = { title: "More" };

/** Phone "More" tab: the screens that don't fit in the bottom tabs. */
export default async function MorePage() {
  const u = await requireVenueManager();
  const { t } = await getT("en");
  const links = [
    { href: "/venue/slots", l: t("ที่ว่าง", "Open slots"), s: t("ปฏิทินและรูปแบบรายสัปดาห์", "Month calendar and weekly pattern") },
    { href: "/venue/rate", l: t("ให้คะแนน", "Rate the night"), s: t("ให้คะแนนแขกเมื่อคืน", "Rate last night's guests") },
    { href: "/venue/invoices", l: t("ใบแจ้งหนี้", "Invoices"), s: t("ใบแจ้งหนี้ ใบเสร็จ และ 50 ทวิ", "Invoices, receipts and 50 ทวิ") },
    { href: "/venue/report", l: t("รายงาน", "Weekly report"), s: t("KOL ที่มา ผู้ติดตาม คอนเทนต์", "KOLs attended, reach, content") },
    { href: "/account/line", l: "LINE", s: t("แจ้งเตือนทาง LINE", "Alerts on LINE") },
    { href: "/venue/team", l: t("ทีม", "Team"), s: u.venueRole === "owner" ? t("เชิญและจัดการผู้ใช้", "Invite and manage users") : t("ดูทีมของร้าน", "See your venue team") },
  ];
  return (
    <Page>
      <div className="flex items-center justify-between lg:hidden">
        <Logo width={92} />
        <LangToggle />
      </div>
      <PageHeader title={t("เพิ่มเติม", "MORE")} />
      <div className="border border-line bg-white">
        {links.map((x) => (
          <Link key={x.href} href={x.href} className="flex items-center justify-between gap-3 border-b border-hair px-3.5 py-3.5 last:border-b-0">
            <div className="flex flex-col gap-0.5">
              <span className="display text-[22px] leading-none">{x.l}</span>
              <span className="text-[12px] text-muted">{x.s}</span>
            </div>
            <span className="font-mono text-[13px] text-muted">→</span>
          </Link>
        ))}
      </div>
      <div className="flex items-center justify-between border border-line bg-white px-3.5 py-3">
        <div>
          <div className="text-[14px] font-semibold">{u.name}</div>
          <div className="font-mono text-[11px] font-medium text-muted">
            {u.venueRole === "owner" ? t("เจ้าของ", "OWNER") : t("ผู้จัดการ", "MANAGER")} · {u.email}
          </div>
        </div>
        <form action={signOut}>
          <button className="font-mono text-[11px] font-semibold text-brand">{t("ออกจากระบบ", "SIGN OUT")}</button>
        </form>
      </div>
    </Page>
  );
}
