import { and, eq, gte, sql } from "drizzle-orm";
import { AppShell, UserBlock } from "@/components/shell/app-shell";
import type { NavItem } from "@/components/shell/nav";
import { VenueTabBar, type VenueTab } from "@/components/venue/tab-bar";
import { LangProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { businessNight } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { signOut } from "@/server/actions/auth";
import { bookings, shortlists, venueNights } from "@/db/schema";
import { requireVenueManager, venueInfo } from "./_lib/data";

export const metadata = { title: { default: "Venue", template: "%s · Venue · Full House" } };

/**
 * Venue portal (V1–V10) for owners and managers. Front of house is sent to /door.
 * Phone: bottom tabs (Home · Shortlist · Requests · Check-in · More).
 * Desktop (lg+): sidebar with the venue chip, nav and the user block.
 */
export default async function VenueLayout({ children }: { children: React.ReactNode }) {
  const u = await requireVenueManager();
  const { t, lang } = await getT("en");
  const tonight = businessNight();
  const { venue, toPick, waiting } = await withAuth(async (tx) => {
    const venue = await venueInfo(tx, u.venueId);
    const [sl] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(shortlists)
      .innerJoin(venueNights, eq(venueNights.id, shortlists.venueNightId))
      .where(and(eq(venueNights.venueId, u.venueId), gte(venueNights.night, tonight), eq(shortlists.status, "published")));
    const [rq] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(bookings)
      .where(and(eq(bookings.venueId, u.venueId), gte(bookings.night, tonight), eq(bookings.status, "requested")));
    return { venue, toPick: sl?.n ?? 0, waiting: rq?.n ?? 0 };
  });

  const nav: NavItem[] = [
    { href: "/venue", label: t("หน้าหลัก", "Home"), exact: true },
    { href: "/venue/slots", label: t("เปิดรับ", "Open slots") },
    { href: "/venue/nights", label: t("ชอร์ตลิสต์", "Shortlists"), badge: toPick ? String(toPick) : undefined },
    { href: "/venue/requests", label: t("คำขอ", "Requests"), sub: waiting ? `${waiting} ${t("รอ", "WAITING")}` : undefined },
    { href: "/venue/check-in", label: t("เช็กอิน", "Check-in"), sub: t("คืนนี้", "TONIGHT") },
    { href: "/venue/rate", label: t("ให้คะแนน", "Ratings") },
    { href: "/venue/invoices", label: t("ใบแจ้งหนี้", "Invoices") },
    { href: "/venue/report", label: t("รายงาน", "Reports") },
    { href: "/venue/team", label: t("ทีม", "Team") },
  ];
  const tabs: VenueTab[] = [
    { href: "/venue", label: t("หน้าหลัก", "Home"), match: ["/venue"], exact: true },
    { href: "/venue/nights", label: t("ชอร์ตลิสต์", "Shortlist"), match: ["/venue/nights"], badge: toPick ? String(toPick) : undefined },
    { href: "/venue/requests", label: t("คำขอ", "Requests"), match: ["/venue/requests"] },
    { href: "/venue/check-in", label: t("เช็กอิน", "Check-in"), match: ["/venue/check-in"] },
    {
      href: "/venue/more",
      label: t("เพิ่มเติม", "More"),
      match: ["/venue/more", "/venue/slots", "/venue/rate", "/venue/invoices", "/venue/report", "/venue/team"],
    },
  ];
  const role = u.venueRole === "owner" ? t("เจ้าของ", "OWNER") : t("ผู้จัดการ", "MANAGER");

  return (
    <LangProvider lang={lang}>
      <AppShell
        nav={nav}
        mobileTabs={false}
        sidebarTop={
          <span className="flex justify-between border border-edge px-2.5 py-2 font-mono text-[11px] font-medium uppercase">
            <span className="truncate">{venue?.name ?? "—"}</span>
          </span>
        }
        sidebarFooter={
          <div className="flex flex-col gap-2.5">
            <UserBlock name={u.name} role={role} />
            <form action={signOut}>
              <button className="font-mono text-[11px] font-medium text-muted hover:text-ink">{t("ออกจากระบบ", "SIGN OUT")}</button>
            </form>
          </div>
        }
      >
        <div className="flex min-h-dvh flex-col">
          <div className="flex-1">{children}</div>
          <VenueTabBar tabs={tabs} />
        </div>
      </AppShell>
    </LangProvider>
  );
}
