import { requireUser, withAuth } from "@/server/auth";
import { adminBadges } from "@/server/admin-badges";
import { founderInbox } from "@/server/queries/inbox";
import { FounderTabBar } from "@/components/admin/mobile/tab-bar";

/**
 * Founder mobile (M1–M7): decisions on the go. Phone 390 first; on desktop the
 * same screens sit in a centered 480px column with the tab bar kept visible.
 */
export default async function FounderMobileLayout({ children }: { children: React.ReactNode }) {
  await requireUser({ roles: ["founder"] });
  const [inbox, badges] = await Promise.all([withAuth((tx) => founderInbox(tx)), adminBadges()]);
  const n = (x: number | undefined) => (x ? String(x) : null);
  return (
    <div className="min-h-dvh bg-canvas/40">
      <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-paper min-[481px]:border-x min-[481px]:border-line">
        <main className="flex-1">{children}</main>
        <FounderTabBar
          tabs={[
            { href: "/admin/m", label: "Today", exact: true },
            { href: "/admin/m/inbox", label: "Inbox", badge: n(inbox.length), also: ["/admin/m/disputes", "/admin/m/applications"] },
            { href: "/admin/m/people", label: "People" },
            { href: "/admin/m/payrun", label: "Money", badge: n(badges.payrun) },
            { href: "/admin/m/more", label: "More" },
          ]}
        />
      </div>
    </div>
  );
}
