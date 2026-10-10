import Link from "next/link";
import { Logo } from "@/components/ui";
import { RoleSwitch } from "@/components/admin/role-switch";
import { cn } from "@/lib/cn";

/** Phone screen padding for /admin/m. */
export function Screen({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-3.5 px-4 pb-8 pt-3", className)}>{children}</div>;
}

/** M1 / M7 top row: logo + FOUNDER | PIC ⇄ box. */
export function TopRow({ alsoPic, className }: { alsoPic: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between", className)}>
      <Logo width={46} />
      <RoleBox alsoPic={alsoPic} />
    </div>
  );
}

/** FOUNDER | PIC ⇄ switch (or a plain FOUNDER chip). */
export function RoleBox({ alsoPic }: { alsoPic: boolean }) {
  return alsoPic ? (
    <div className="w-[150px]">
      <RoleSwitch current="founder" compact />
    </div>
  ) : (
    <span className="border-[1.5px] border-ink bg-ink px-3 py-2 font-mono text-[10px] font-semibold text-white">FOUNDER</span>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="font-mono text-[11px] font-semibold text-ink">
      ← {children}
    </Link>
  );
}

/** Group heading + white card with link rows (M7). */
export function LinkGroup({ title, rows }: { title: string; rows: { href: string; label: string; hint?: React.ReactNode; muted?: boolean }[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="label" style={{ fontSize: 10 }}>
        {title}
      </div>
      <div className="border border-line bg-white">
        {rows.map((r) => (
          <Link key={r.href + r.label} href={r.href} className="flex items-center justify-between gap-3 border-b border-hair px-3.5 py-3.5 last:border-b-0">
            <span className="text-[15px] font-semibold">{r.label}</span>
            <span className={cn("flex items-center gap-2 font-mono text-[11px] font-semibold", r.muted ? "text-faint" : "text-brand")}>
              {r.hint}
              <span className="text-[14px] text-faint">›</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
