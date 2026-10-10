import { AppShell, UserBlock } from "@/components/shell/app-shell";
import { RoleSwitch } from "@/components/admin/role-switch";
import { requireUser } from "@/server/auth";
import { adminBadges } from "@/server/admin-badges";
import { signOut } from "@/server/actions/auth";
import type { NavItem } from "@/components/shell/nav";

/**
 * Founder admin — desktop first (1440 designs F1–F16). On a phone, the founder
 * also has /admin/m (M1–M7) for decisions on the go.
 */
export default async function DeskLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser({ roles: ["founder", "accountant"] });
  const b = u.role === "founder" ? await adminBadges() : null;
  const n = (x: number | undefined) => (x ? String(x) : undefined);
  const nav: NavItem[] =
    u.role === "accountant"
      ? [{ href: "/admin/money/exports", label: "Exports" }]
      : [
          { href: "/admin", label: "Dashboard", exact: true, badge: n(b?.disputes) },
          { href: "/admin/applications", label: "Applications", badge: n(b?.applications) },
          { href: "/admin/people", label: "Roster" },
          { href: "/admin/rates", label: "Rate card" },
          { href: "/admin/shortlists", label: "Shortlists", badge: n(b?.drafts) },
          { href: "/admin/bookings", label: "Bookings" },
          { href: "/admin/venues", label: "Venues", sub: n(b?.venues) },
          { href: "/admin/money/billing", label: "Billing", badge: n(b?.to_issue) },
          { href: "/admin/money/receipts", label: "Payments received", badge: n(b?.overdue) },
          { href: "/admin/money/payrun", label: "Pay run", badge: n(b?.payrun) },
          { href: "/admin/money/tax", label: "Tax" },
          { href: "/admin/money/expenses", label: "Expenses" },
          { href: "/admin/money/pnl", label: "P&L and cash" },
          { href: "/admin/blacklist", label: "Blacklist" },
          { href: "/admin/settings", label: "Settings" },
        ];
  return (
    <AppShell
      nav={nav}
      mobileTabs={false}
      sidebarFooter={
        <div className="flex flex-col gap-2.5">
          <UserBlock name={u.name} role={u.role === "accountant" ? "ACCOUNTANT" : u.alsoPic ? "FOUNDER · PIC" : "FOUNDER"} />
          {u.role === "founder" && u.alsoPic && <RoleSwitch current="founder" compact />}
          <a href="/account/line" className="font-mono text-[11px] font-medium text-muted hover:text-ink">LINE</a>
          <form action={signOut}>
            <button className="font-mono text-[11px] font-medium text-muted hover:text-ink">SIGN OUT</button>
          </form>
        </div>
      }
    >
      {/* phone visitors get a pointer to the mobile founder app */}
      <div className="flex items-center justify-between border-b border-line bg-white px-4 py-2.5 lg:hidden">
        <span className="font-mono text-[11px] font-semibold">FULL HOUSE · ADMIN</span>
        <a href="/admin/m" className="font-mono text-[11px] font-semibold text-brand">
          PHONE VIEW →
        </a>
      </div>
      {children}
    </AppShell>
  );
}
