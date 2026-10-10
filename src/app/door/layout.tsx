import { eq } from "drizzle-orm";
import { venues } from "@/db/schema";
import { AppShell, UserBlock } from "@/components/shell/app-shell";
import type { NavItem } from "@/components/shell/nav";
import { LangProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { requireUser, withAuth } from "@/server/auth";

export const metadata = { title: { default: "Door · Full House", template: "%s · Full House" } };

/** Front of house (H1–H5). Owners and managers may also open the door list. English by default. */
export default async function DoorLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser({ roles: ["venue"] });
  const { t, lang } = await getT("en");
  const venueName = u.venueId
    ? await withAuth(async (tx) => (await tx.select({ name: venues.name }).from(venues).where(eq(venues.id, u.venueId!)))[0]?.name ?? "")
    : "";
  const role =
    u.venueRole === "owner" ? t("เจ้าของ", "OWNER") : u.venueRole === "manager" ? t("ผู้จัดการ", "MANAGER") : t("หน้าประตู", "FRONT OF HOUSE");
  const nav: NavItem[] = [
    { href: "/door", label: t("รายชื่อแขก", "Guest list"), exact: true },
    { href: "/door/account", label: t("บัญชี", "Account") },
  ];
  return (
    <LangProvider lang={lang}>
      <AppShell
        nav={nav}
        sidebarTop={
          <span className="border border-edge px-2.5 py-2 font-mono text-[11px] font-medium">{(venueName || "VENUE").toUpperCase()} · DOOR</span>
        }
        sidebarFooter={<UserBlock name={u.name} role={role} />}
      >
        {children}
      </AppShell>
    </LangProvider>
  );
}
