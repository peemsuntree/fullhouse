import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { SideNav, TabBar, type NavItem } from "./nav";

/**
 * Responsive app frame used by every portal:
 *  - phone: content + sticky bottom tab bar (design: 390px screens)
 *  - desktop (lg+): 220px white sidebar with logo, nav, user footer (design: 1440 screens)
 */
export function AppShell({
  nav,
  sidebarTop,
  sidebarFooter,
  children,
  mobileTabs = true,
}: {
  nav: NavItem[];
  /** under the logo, e.g. "MAISON NOIR · DOOR" chip */
  sidebarTop?: React.ReactNode;
  /** user block / role switch */
  sidebarFooter?: React.ReactNode;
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
        <div className="flex shrink-0 flex-col gap-2.5 border-t border-line px-6 pb-5 pt-3">
          <div>
            <LangToggle />
          </div>
          {sidebarFooter}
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

export function UserBlock({ name, role }: { name: string; role: string }) {
  return (
    <div>
      <div className="text-[14px] font-semibold">{name}</div>
      <div className="font-mono text-[11px] font-medium text-muted">{role}</div>
    </div>
  );
}
