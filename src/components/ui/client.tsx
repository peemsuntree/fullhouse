"use client";
/**
 * Interactive UI pieces (client components).
 */
import { createContext, useCallback, useContext, useEffect, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { buttonClass, type ButtonVariant } from "./index";
import { setLang } from "@/lib/i18n/actions";
import { useLang } from "@/lib/i18n/client";

/** Bottom sheet on phone, centered panel on desktop. Red top edge like the design. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  edge = "brand",
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  edge?: "brand" | "ink";
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-[rgba(20,17,17,.45)] md:items-center md:justify-center" onClick={onClose}>
      <div
        className={cn(
          "max-h-[92vh] w-full overflow-y-auto bg-white px-4 pb-8 pt-4 md:max-w-[480px] md:pb-6",
          edge === "brand" ? "border-t-4 border-brand" : "border-t-4 border-ink",
        )}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="label">{title}</span>
          <button onClick={onClose} className="p-1.5 text-[20px] leading-none" aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Square toggle switch from the design (44×26). */
export function Toggle({ on, onChange, disabled, name }: { on: boolean; onChange?: (v: boolean) => void; disabled?: boolean; name?: string }) {
  return (
    <>
      {name && <input type="hidden" name={name} value={on ? "1" : "0"} />}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={disabled}
        onClick={() => onChange?.(!on)}
        className={cn("relative h-[26px] w-11 shrink-0 transition-colors", on ? "bg-brand" : "bg-edge")}
      >
        <span className="absolute top-[3px] h-5 w-5 bg-white transition-all" style={{ left: on ? 21 : 3 }} />
      </button>
    </>
  );
}

/** "TH / EN" switch. */
export function LangToggle({ className, invert, bare }: { className?: string; invert?: boolean; bare?: boolean }) {
  const lang = useLang();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setLang(lang === "th" ? "en" : "th");
          router.refresh();
        })
      }
      className={cn(
        "font-mono text-[11px] font-medium",
        bare ? "text-[10.5px] text-muted hover:text-ink" : "px-2.5 py-1.5",
        !bare && (invert ? "border border-white/60 text-white" : "border border-edge bg-white text-ink"),
        className,
      )}
    >
      <span className={cn(lang === "th" ? "font-semibold" : "opacity-60", bare && (lang === "th" ? "text-ink opacity-100" : "text-faint"))}>TH</span>
      {" / "}
      <span className={cn(lang === "en" ? "font-semibold" : "opacity-60", bare && (lang === "en" ? "text-ink opacity-100" : "text-faint"))}>EN</span>
    </button>
  );
}

/** − n + stepper. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  name,
  size = "md",
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  name?: string;
  size?: "sm" | "md" | "lg";
}) {
  const h = { sm: "h-9 w-9 text-[16px]", md: "h-11 w-11 text-[18px]", lg: "h-14 w-14 text-[24px]" }[size];
  const v = { sm: "w-8 text-[18px]", md: "w-12 text-[24px]", lg: "w-16 text-[40px]" }[size];
  return (
    <div className="inline-flex items-center border border-line bg-white">
      {name && <input type="hidden" name={name} value={value} />}
      <button type="button" className={cn(h, "border-r border-line")} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>
        −
      </button>
      <span className={cn("display text-center", v)}>{value}</span>
      <button type="button" className={cn(h, "border-l border-line")} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>
        +
      </button>
    </div>
  );
}

/** Submit button that shows pending state inside a <form action={…}>. */
export function SubmitButton({
  children,
  pendingLabel,
  variant = "brand",
  display,
  size,
  block,
  className,
  name,
  value,
  disabled,
}: {
  children: React.ReactNode;
  pendingLabel?: React.ReactNode;
  variant?: ButtonVariant;
  display?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  block?: boolean;
  className?: string;
  name?: string;
  value?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending || disabled} className={cn(buttonClass(variant, { display, size, block }), className)}>
      {pending ? (pendingLabel ?? "…") : children}
    </button>
  );
}

/**
 * Run a server action from a button with pending state + error message.
 * <ActionButton action={() => confirmPick(id)}>Confirm</ActionButton>
 */
export function ActionButton({
  action,
  children,
  variant = "brand",
  display,
  size,
  block,
  className,
  confirm,
  disabled,
}: {
  action: () => Promise<unknown>;
  children: React.ReactNode;
  variant?: ButtonVariant;
  display?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  block?: boolean;
  className?: string;
  confirm?: string;
  disabled?: boolean;
}) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  return (
    <>
      <button
        type="button"
        disabled={pending || disabled}
        className={cn(buttonClass(variant, { display, size, block }), className)}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setErr(null);
          start(async () => {
            try {
              const r = (await action()) as { error?: string } | undefined;
              if (r && typeof r === "object" && "error" in r && r.error) setErr(r.error);
              else router.refresh();
            } catch (e) {
              setErr(e instanceof Error ? e.message : "Something went wrong");
            }
          });
        }}
      >
        {pending ? "…" : children}
      </button>
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
    </>
  );
}

/** Filter tabs row (All / Waiting / Inside / Done). */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: {
  items: { value: T; label: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid border border-line bg-white", className)} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))` }}>
      {items.map((i) => (
        <button
          key={i.value}
          type="button"
          onClick={() => onChange(i.value)}
          className={cn("h-10 px-2 text-[13px] font-semibold", value === i.value ? "bg-ink text-white" : "bg-white text-muted")}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

const DrawerCloseCtx = createContext<(() => void) | null>(null);

// Shipped with the component (React hoists + dedupes it) so the motion never depends on globals.css.
const DRAWER_CSS = `
@keyframes fh-fade-in { from { opacity: 0 } }
@keyframes fh-fade-out { to { opacity: 0 } }
@keyframes fh-slide-in { from { transform: translateX(100%) } }
@keyframes fh-slide-out { to { transform: translateX(100%) } }
.fh-drawer-backdrop { background: rgba(20, 17, 17, 0.4); animation: fh-fade-in 220ms ease-out both }
.fh-drawer-backdrop[data-closing] { animation: fh-fade-out 200ms ease-in both }
.fh-drawer-panel { animation: fh-slide-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both }
.fh-drawer-backdrop[data-closing] .fh-drawer-panel { animation: fh-slide-out 200ms ease-in both }
`;

/** ✕ for content inside a bare Drawer — plays the slide-out, then closes. Falls back to a link outside a drawer. */
export function DrawerClose({ href, className }: { href?: string; className?: string }) {
  const close = useContext(DrawerCloseCtx);
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (close ? close() : href && router.push(href, { scroll: false }))}
      className={cn("p-1 text-[20px] leading-none text-ink", className)}
      aria-label="Close"
    >
      ✕
    </button>
  );
}

/**
 * Right-hand drawer over the page (desktop editing panels). Full-screen sheet on
 * phone. Closes on ✕, Esc and a click on the backdrop.
 */
export function Drawer({
  open,
  onClose,
  title,
  actions,
  children,
  width = 520,
  bare,
}: {
  open: boolean;
  onClose: () => void;
  /** no header bar — the content has its own title and close */
  bare?: boolean;
  /** small mono label in the drawer header */
  title?: React.ReactNode;
  /** right side of the drawer header (e.g. HISTORY link) */
  actions?: React.ReactNode;
  children: React.ReactNode;
  width?: number;
}) {
  // play the slide-out, then tell the parent to close
  const [closing, setClosing] = useState(false);
  const close = useCallback(() => {
    setClosing(true);
    // stay slid-out until the parent unmounts us (a route drawer waits for navigation) — resetting here flashed it back in
    setTimeout(onClose, 200);
  }, [onClose]);
  // reopened after a close (state drawers): start from the slide-in again
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setClosing(false);
  }
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [open, close]);
  if (!open) return null;
  return (
    <div className="fh-drawer-backdrop fixed inset-0 z-50 flex justify-end" data-closing={closing || undefined} onClick={close}>
      <style href="fh-drawer" precedence="default">
        {DRAWER_CSS}
      </style>
      <aside
        role="dialog"
        aria-modal="true"
        className="fh-drawer-panel flex h-full w-full flex-col border-l-4 border-ink bg-white shadow-[0_0_60px_rgba(20,17,17,.25)]"
        style={{ maxWidth: width }}
        onClick={(e) => e.stopPropagation()}
      >
        {!bare && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3.5">
            <span className="label">{title}</span>
            <div className="flex items-center gap-3">
              {actions}
              <button type="button" onClick={close} className="p-1 text-[20px] leading-none" aria-label="Close">
                ✕
              </button>
            </div>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <DrawerCloseCtx.Provider value={close}>{children}</DrawerCloseCtx.Provider>
        </div>
      </aside>
    </div>
  );
}
