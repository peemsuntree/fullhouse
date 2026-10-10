import { sql } from "drizzle-orm";
import { AppShell, UserBlock } from "@/components/shell/app-shell";
import { RoleSwitch } from "@/components/admin/role-switch";
import { PicTabs } from "@/components/pic/tabs";
import { ScopeToggle } from "@/components/pic/scope-toggle";
import type { NavItem } from "@/components/shell/nav";
import { LangProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { businessNight } from "@/lib/time";
import { requireUser, withAuth } from "@/server/auth";
import { signOut } from "@/server/actions/auth";
import { scopeAll } from "./_lib/scope";

export const metadata = { title: { default: "PIC", template: "%s · PIC · Full House" } };

/**
 * PIC app (P1–P9). Phone first with bottom tabs; desktop gets the left nav.
 * Founders who also run nights (alsoPic) use it too, with the FOUNDER ⇄ PIC switch.
 */
export default async function PicLayout({ children }: LayoutProps<"/pic">) {
  const u = await requireUser({ roles: ["pic", "founder"] });
  const { t, lang } = await getT("th");
  const all = await scopeAll(u);
  const tonight = businessNight();
  const [b] = await withAuth((tx) =>
    tx.execute<{ confirm: number; apps: number }>(sql`select
      (select count(*)::int from bookings bk join venues v on v.id = bk.venue_id
        where bk.status = 'requested' and bk.night >= ${tonight} and (${all} or v.pic_user_id = ${u.id})) as confirm,
      (select count(*)::int from night_applications a join venue_nights n on n.id = a.venue_night_id join venues v on v.id = n.venue_id
        where a.status = 'pending' and n.night >= ${tonight} and (${all} or v.pic_user_id = ${u.id})) as apps`),
  );
  const badge = (n: number | undefined) => (n ? String(n) : undefined);
  const th = lang === "th";
  const nav: NavItem[] = [
    { href: "/pic", label: t("คืนนี้", "Tonight"), sub: th ? "TONIGHT" : undefined, exact: true },
    { href: "/pic/confirm", label: t("ยืนยัน", "Confirm"), sub: th ? "CONFIRM" : undefined, badge: badge(b?.confirm) },
    { href: "/pic/check-in", label: t("เช็คอิน", "Check-in"), sub: th ? "CHECK-IN" : undefined },
    { href: "/pic/shortlists", label: "Shortlists", sub: "BUILDER" },
    { href: "/pic/applications", label: t("ใบสมัคร", "Applications"), sub: th ? "APPLY" : undefined, badge: badge(b?.apps) },
    { href: "/pic/roster", label: "Roster", sub: "PEOPLE" },
    { href: "/pic/incidents", label: t("เหตุการณ์", "Incidents"), sub: th ? "INCIDENTS" : undefined },
    { href: "/pic/kpi", label: "KPI", sub: "MINE" },
  ];
  const tabs = [
    { href: "/pic", en: "TONIGHT", th: t("คืนนี้", "tonight"), exact: true },
    { href: "/pic/confirm", en: "CONFIRM", th: t("ยืนยัน", "confirm"), badge: b?.confirm },
    { href: "/pic/check-in", en: "CHECK-IN", th: t("เช็คอิน", "door") },
    { href: "/pic/roster", en: "ROSTER", th: t("คน", "people") },
    { href: "/pic/kpi", en: "KPI", th: t("ของฉัน", "mine") },
  ];
  const isFounder = u.role === "founder";
  return (
    <LangProvider lang={lang}>
      <AppShell
        nav={nav}
        mobileTabs={false}
        sidebarFooter={
          <div className="flex flex-col gap-2.5">
            <UserBlock name={u.name} role={isFounder ? "FOUNDER · PIC" : "PIC"} />
            {isFounder && u.alsoPic && <RoleSwitch current="pic" compact />}
            {isFounder && <ScopeToggle all={all} />}
            <a href="/account/line" className="font-mono text-[11px] font-medium text-muted hover:text-ink">LINE</a>
            <form action={signOut}>
              <button className="font-mono text-[11px] font-medium text-muted hover:text-ink">SIGN OUT</button>
            </form>
          </div>
        }
      >
        {children}
        <PicTabs items={tabs} />
      </AppShell>
    </LangProvider>
  );
}
