import { cn } from "@/lib/cn";

/**
 * The one page header. Every screen uses it so the headline sits at the same
 * spot and size on every page: mono kicker → Anton headline (48 phone / 56
 * desktop). Anything in `right` (buttons, counters, CTAs) is top-aligned and
 * never moves the headline. `sub` is an optional short line under the title.
 */
export function PageHeader({
  kicker,
  title,
  count,
  sub,
  right,
  rightInline,
  rightClassName,
  className,
}: {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  /** red number after the title ("CONFIRM 4") */
  count?: React.ReactNode;
  sub?: React.ReactNode;
  right?: React.ReactNode;
  /** keep `right` beside the title on phone too (big counters like INSIDE 3/7) */
  rightInline?: boolean;
  /** e.g. "hidden lg:block" when `right` is desktop-only */
  rightClassName?: string;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6",
        rightInline ? "flex-row items-start justify-between" : "flex-col",
        className,
      )}
    >
      <div className="min-w-0">
        {/* the kicker line is always there so headlines line up page to page */}
        {/* above the headline: Anton's tall line box overlaps it and would swallow back-link clicks */}
        <div className="label relative z-10 min-h-[15px] lg:truncate">{kicker ?? " "}</div>
        <h1 className="display mt-1 text-[48px] leading-[0.95] lg:text-[56px]">
          {title}
          {count !== undefined && count !== null && <span className="text-brand"> {count}</span>}
        </h1>
        {sub && <div className="mt-1.5 text-[13px] text-muted">{sub}</div>}
      </div>
      {right && <div className={cn("shrink-0", rightClassName)}>{right}</div>}
    </header>
  );
}
