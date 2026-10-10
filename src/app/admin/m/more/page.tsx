import { sql } from "drizzle-orm";
import { withAuth } from "@/server/auth";
import { signOut } from "@/server/actions/auth";
import { RoleSwitch } from "@/components/admin/role-switch";
import { LinkGroup, Screen } from "@/components/admin/mobile/ui";
import { LangToggle } from "@/components/ui/client";

export const metadata = { title: "More" };

const DESKTOP = "BEST ON DESKTOP";

/** M7 · More — every admin area, with live counts. */
export default async function MorePage() {
  const { u, c } = await withAuth(async (tx, u) => {
    const [c] = await tx.execute<{
      roster: number;
      applications: number;
      venues: number;
      blacklist: number;
      to_issue: number;
      overdue: number;
      payrun: number;
    }>(sql`select
      (select count(*)::int from people where deleted_at is null and merged_into_id is null and status <> 'blacklisted') as roster,
      (select count(*)::int from join_applications where status in ('pending','held')) as applications,
      (select count(*)::int from venues where deleted_at is null) as venues,
      (select count(*)::int from people where deleted_at is null and status = 'blacklisted') as blacklist,
      (select count(*)::int from invoices where status = 'draft') as to_issue,
      (select count(*)::int from invoices where status in ('issued','part_paid') and due_date < current_date) as overdue,
      (select count(*)::int from payouts where status in ('due','blocked')) as payrun`);
    return { u, c };
  });
  const n = (x: number, suffix = "") => (x ? `${x}${suffix}` : undefined);

  return (
    <Screen>
      <div className="mt-1 flex items-end justify-between">
        <h1 className="display text-[48px]">More</h1>
        <LangToggle />
      </div>

      <LinkGroup
        title="People + venues"
        rows={[
          { href: "/admin/m/people", label: "Roster", hint: n(c.roster) },
          { href: "/admin/m/applications", label: "Applications", hint: n(c.applications) },
          { href: "/admin/venues", label: "Venues", hint: n(c.venues) },
          { href: "/admin/blacklist", label: "Blacklist", hint: n(c.blacklist) },
          { href: "/admin/m/disputes", label: "Disputes" },
        ]}
      />
      <LinkGroup
        title="Money"
        rows={[
          { href: "/admin/money/billing", label: "Billing", hint: n(c.to_issue, " to issue") },
          { href: "/admin/money/receipts", label: "Payments received", hint: n(c.overdue, " overdue") },
          { href: "/admin/m/payrun", label: "Pay run", hint: n(c.payrun, " due") },
          { href: "/admin/money/tax", label: "Tax", hint: DESKTOP, muted: true },
          { href: "/admin/money/pnl", label: "P&L", hint: DESKTOP, muted: true },
          { href: "/admin/money/expenses", label: "Expenses", hint: DESKTOP, muted: true },
        ]}
      />
      <LinkGroup
        title="Set-up"
        rows={[
          { href: "/admin/rates", label: "Price guide", hint: DESKTOP, muted: true },
          { href: "/admin/settings", label: "Settings and users", hint: DESKTOP, muted: true },
          { href: "/admin/audit", label: "Audit log", hint: DESKTOP, muted: true },
          { href: "/admin", label: "Full desktop admin", hint: DESKTOP, muted: true },
        ]}
      />

      <div className="mt-2 flex flex-col gap-2">
        {u.alsoPic ? (
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-semibold text-muted">SWITCH TO PIC</span>
            <div className="flex-1">
              <RoleSwitch current="founder" />
            </div>
          </div>
        ) : (
          <div className="flex h-11 items-center justify-center border-[1.5px] border-ink bg-ink font-mono text-[11px] font-semibold text-white">FOUNDER</div>
        )}
        <div className="flex items-center justify-between pt-1">
          <span className="font-mono text-[11px] text-muted">
            {u.name} · {u.email}
          </span>
          <form action={signOut}>
            <button className="font-mono text-[11px] font-semibold text-muted hover:text-ink">SIGN OUT</button>
          </form>
        </div>
      </div>
    </Screen>
  );
}
