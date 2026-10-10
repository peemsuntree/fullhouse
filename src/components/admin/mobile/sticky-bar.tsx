import { cn } from "@/lib/cn";

/** Bottom action bar that sticks just above the founder tab bar. */
export function StickyBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn("sticky z-20 -mx-4 border-t border-line bg-paper/95 px-4 pb-3 pt-3 backdrop-blur", className)}
      style={{ bottom: "calc(55px + max(env(safe-area-inset-bottom), 10px))" }}
    >
      {children}
    </div>
  );
}
