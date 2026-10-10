import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { signOut } from "@/server/actions/auth";
import { SideNav, TabBar, type NavItem } from "./nav";

/**
 * Responsive app frame used by every portal:
 *  - phone: content + sticky bottom tab bar (design: 390px screens)
 *  - desktop (lg+): 220px white sidebar with logo, nav, user footer (design: 1440 screens)
 */
export function AppShell({
  nav,
  sidebarTop,
  user,
  controls,
  children,
  mobileTabs = true,
}: {
  nav: NavItem[];
  /** under the logo, e.g. "MAISON NOIR · DOOR" chip */
  sidebarTop?: React.ReactNode;
  /** signed-in user shown in the sidebar footer */
  user?: { name: string; role: string };
  /** role / scope switches above the footer links */
  controls?: React.ReactNode;
  children: React.ReactNode;
  mobileTabs?: boolean;
}) {
  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[220px_minmax(0,1fr)]">
      {/* logo + footer stay put; only the nav scrolls when it doesn't fit */}
      <aside className="hidden border-r border-line bg-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex shrink-0 flex-col gap-5 px-3.5 pb-4 pt-6">
          <Logo width={110} className="ml-1.5" />
          {sidebarTop}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-3">
          <SideNav items={nav} />
        </div>
        <div className="flex shrink-0 flex-col gap-3 border-t border-line px-4 pb-4 pt-3.5">
          {user && (
            <div className="flex items-center gap-2.5">
              <span className="display flex h-9 w-9 shrink-0 items-center justify-center bg-ink text-[17px] text-white">
                {user.name.trim().charAt(0).toUpperCase() || "·"}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[14px] font-semibold leading-tight">{user.name}</div>
                <div className="truncate font-mono text-[10px] font-medium text-muted">{user.role}</div>
              </div>
            </div>
          )}
          {controls}
          <div className="flex items-center justify-between border-t border-hair pt-2.5 font-mono text-[10.5px] font-semibold text-muted">
            <LangToggle className="px-2 py-1 text-[10.5px]" />
            <a href="/account/line" className="hover:text-ink">
              LINE
            </a>
            <form action={signOut}>
              <button className="hover:text-brand">SIGN OUT</button>
            </form>
          </div>
        </div>
      </aside>
      <div className="flex min-h-dvh min-w-0 flex-col">
        <main className="flex-1">{children}</main>
        {mobileTabs && <TabBar items={nav} />}
      </div>
    </div>
  );
}

/** Standard page padding: phone 16px, desktop 32px. */
export function Page({ children, className = "", wide }: { children: React.ReactNode; className?: string; wide?: boolean }) {
  return (
    <div className={`mx-auto flex w-full flex-col gap-3.5 px-4 pb-8 pt-3 lg:gap-5 lg:px-8 lg:pb-10 lg:pt-7 ${wide ? "" : "max-w-[1400px]"} ${className}`}>
      {children}
    </div>
  );
}

