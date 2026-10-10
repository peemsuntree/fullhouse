"use client";
/**
 * Interactive UI pieces (client components).
 */
import { useEffect, useState, useTransition } from "react";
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
