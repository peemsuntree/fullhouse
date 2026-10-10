/**
 * Full House UI kit. Server-safe primitives (no hooks). Interactive pieces live
 * in ./client.tsx. Match the design files: square corners, 1px #E2DCD7 lines,
 * Anton for numbers/headlines, IBM Plex Mono for labels.
 */
import Link from "next/link";
import { cn } from "@/lib/cn";

/* ───────── type ───────── */

export function Display({
  as: Tag = "div",
  size = 44,
  className,
  children,
  style,
}: {
  as?: "div" | "h1" | "h2" | "h3" | "span";
  size?: number;
  className?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <Tag className={cn("display", className)} style={{ fontSize: size, ...style }}>
      {children}
    </Tag>
  );
}

export function Label({ className, children, size = 11 }: { className?: string; children: React.ReactNode; size?: number }) {
  return (
    <div className={cn("label", className)} style={{ fontSize: size }}>
      {children}
    </div>
  );
}

/** Mono value: "@mint.ss · pax 2" */
export function Mono({ className, children, size = 12 }: { className?: string; children: React.ReactNode; size?: number }) {
  return (
    <span className={cn("font-mono font-medium", className)} style={{ fontSize: size }}>
      {children}
    </span>
  );
}

/** Page header: mono kicker over a display title, optional right side. */
export function PageTitle({
  kicker,
  title,
  size = 44,
  right,
  className,
}: {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  size?: number;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {kicker && <Label>{kicker}</Label>}
        <Display as="h1" size={size} className="mt-0.5">
          {title}
        </Display>
      </div>
      {right && <div className="shrink-0 text-right">{right}</div>}
    </div>
  );
}

/* ───────── badges ───────── */

export type Tone =
  | "neutral"
  | "ink"
  | "brand"
  | "brandSoft"
  | "ok"
  | "okSoft"
  | "warn"
  | "warnSoft"
  | "outline"
  | "outlineBrand"
  | "outlineWarn";

const TONES: Record<Tone, string> = {
  neutral: "bg-chip text-muted",
  ink: "bg-ink text-white",
  brand: "bg-brand text-white",
  brandSoft: "bg-brand-soft text-brand",
  ok: "bg-ok text-white",
  okSoft: "bg-ok-soft text-ok-ink",
  warn: "bg-warn text-ink",
  warnSoft: "bg-warn-soft text-warn-ink",
  outline: "border border-ink text-ink",
  outlineBrand: "border border-brand text-brand",
  outlineWarn: "border border-warn-ink text-warn-ink",
};

export function Badge({ tone = "neutral", className, children, size = 11 }: { tone?: Tone; className?: string; children: React.ReactNode; size?: number }) {
  return (
    <span
      className={cn("inline-flex items-center whitespace-nowrap px-2 py-1 font-mono font-semibold leading-none", TONES[tone], className)}
      style={{ fontSize: size }}
    >
      {children}
    </span>
  );
}

/** Black header chip: "MAISON NOIR · DOOR" */
export function Chip({ children, className, tone = "ink" }: { children: React.ReactNode; className?: string; tone?: Tone }) {
  return <Badge tone={tone} className={cn("px-2 py-1", className)}>{children}</Badge>;
}

/* ───────── buttons ───────── */

export type ButtonVariant = "brand" | "ink" | "ok" | "outline" | "outlineInk" | "outlineBrand" | "ghost" | "white";

const BTN: Record<ButtonVariant, string> = {
  brand: "bg-brand text-white hover:brightness-95",
  ink: "bg-ink text-white hover:bg-black",
  ok: "bg-ok text-white hover:brightness-95",
  outline: "bg-white text-ink border-[1.5px] border-edge hover:border-ink",
  outlineInk: "bg-white text-ink border-[1.5px] border-ink",
  outlineBrand: "bg-white text-brand border-[1.5px] border-brand",
  ghost: "bg-transparent text-muted hover:text-ink",
  white: "bg-white text-ink",
};

export function buttonClass(variant: ButtonVariant = "brand", opts: { display?: boolean; size?: "sm" | "md" | "lg" | "xl"; block?: boolean } = {}) {
  const size = opts.size ?? "md";
  const h = { sm: "h-9 px-3 text-[13px]", md: "h-12 px-4 text-[15px]", lg: "h-[52px] px-4 text-[18px]", xl: "h-14 px-5 text-[20px]" }[size];
  return cn(
    "inline-flex items-center justify-center gap-2 select-none transition disabled:opacity-40",
    opts.display ? "display" : "font-semibold",
    h,
    opts.block && "w-full",
    BTN[variant],
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  display?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  block?: boolean;
};

export function Button({ variant = "brand", display, size, block, className, ...rest }: BtnProps) {
  return <button {...rest} className={cn(buttonClass(variant, { display, size, block }), className)} />;
}

export function ButtonLink({
  href,
  variant = "brand",
  display,
  size,
  block,
  className,
  children,
}: {
  href: string;
  variant?: ButtonVariant;
  display?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  block?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={cn(buttonClass(variant, { display, size, block }), className)}>
      {children}
    </Link>
  );
}

/* ───────── surfaces ───────── */

export function Card({ className, children, edge }: { className?: string; children: React.ReactNode; edge?: string }) {
  return (
    <div className={cn("border border-line bg-white", className)} style={edge ? { borderLeft: `4px solid ${edge}` } : undefined}>
      {children}
    </div>
  );
}

/** Rows inside a card separated by hairlines. */
export function Row({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("border-b border-hair px-3.5 py-2.5 last:border-b-0", className)}>{children}</div>;
}

/** Label / value list ("Venue · Maison Noir"). */
export function Facts({ items, className }: { items: { l: React.ReactNode; v: React.ReactNode; tone?: "ok" | "brand" | "warn" | "muted" }[]; className?: string }) {
  const tone = { ok: "text-ok-ink", brand: "text-brand", warn: "text-warn-ink", muted: "text-muted" };
  return (
    <div className={cn("border border-line bg-white", className)}>
      {items.map((f, i) => (
        <div key={i} className="flex justify-between gap-3 border-b border-hair px-3.5 py-2.5 text-[14px] last:border-b-0">
          <span className="text-muted">{f.l}</span>
          <span className={cn("text-right font-semibold", f.tone && tone[f.tone])}>{f.v}</span>
        </div>
      ))}
    </div>
  );
}

/** Grid of stat tiles separated by 1px lines. */
export function Stats({
  items,
  cols,
  className,
  size = 28,
}: {
  items: { l: React.ReactNode; v: React.ReactNode; sub?: React.ReactNode; tone?: "ok" | "brand" | "warn" }[];
  cols?: number;
  className?: string;
  size?: number;
}) {
  const tone = { ok: "text-ok-ink", brand: "text-brand", warn: "text-warn-ink" };
  return (
    <div
      className={cn("grid gap-px border border-line bg-line", className)}
      style={{ gridTemplateColumns: `repeat(${cols ?? items.length}, minmax(0,1fr))` }}
    >
      {items.map((s, i) => (
        <div key={i} className="min-w-0 bg-white p-3">
          <Label size={10}>{s.l}</Label>
          <div className={cn("display mt-1 truncate", s.tone && tone[s.tone])} style={{ fontSize: size, lineHeight: 1.05 }}>
            {s.v}
          </div>
          {s.sub && <div className="mt-0.5 text-[12px] text-muted">{s.sub}</div>}
        </div>
      ))}
    </div>
  );
}

/** Slots bar: one segment per slot/guest. */
export function Segments({ colors, height = 6, gap = 3, className }: { colors: string[]; height?: number; gap?: number; className?: string }) {
  return (
    <div className={cn("flex", className)} style={{ gap }}>
      {colors.map((c, i) => (
        <div key={i} className="flex-1" style={{ height, background: c }} />
      ))}
    </div>
  );
}
export const SEG = { ok: "#1F9D55", ink: "#141111", brand: "#D6121F", warn: "#F2B544", empty: "#E2DCD7" };

/** Horizontal meter (budget). */
export function Meter({ value, max, className, warnAt = 0.9 }: { value: number; max: number; className?: string; warnAt?: number }) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const over = max > 0 && value > max;
  return (
    <div className={cn("h-2 w-full bg-line", className)}>
      <div className={cn("h-full", over ? "bg-brand" : pct >= warnAt ? "bg-warn" : "bg-ink")} style={{ width: `${pct * 100}%` }} />
    </div>
  );
}

/* ───────── photos ───────── */

/** Photo or striped placeholder. Pass a signed URL from fileUrl(). */
export function Photo({
  src,
  alt = "",
  className,
  ratio,
  label,
  dim,
}: {
  src?: string | null;
  alt?: string;
  className?: string;
  ratio?: string;
  label?: string;
  dim?: boolean;
}) {
  return (
    <div className={cn("relative overflow-hidden", !src && "stripes", className)} style={{ aspectRatio: ratio, opacity: dim ? 0.45 : 1 }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      ) : label ? (
        <span className="absolute bottom-1.5 left-1.5 font-mono text-[9px] font-medium text-faint">{label}</span>
      ) : null}
    </div>
  );
}

/* ───────── forms ───────── */

export const inputClass =
  "h-12 w-full border-[1.5px] border-edge bg-white px-3.5 text-[15px] text-ink outline-none placeholder:text-faint focus:border-ink";

export function Field({ label, hint, error, children, className }: { label: React.ReactNode; hint?: React.ReactNode; error?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <Label size={10}>{label}</Label>
      {children}
      {hint && <span className="text-[12px] leading-snug text-muted">{hint}</span>}
      {error && <span className="text-[12px] font-semibold text-brand">{error}</span>}
    </label>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputClass, props.className)} />;
}
export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(inputClass, "h-auto min-h-[80px] py-2.5 leading-relaxed", props.className)} />;
}
export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(inputClass, "appearance-none bg-white pr-8", props.className)} />;
}

/** Inline notice bars. */
export function Notice({ tone = "warn", children, className }: { tone?: "warn" | "brand" | "ok" | "neutral" | "ink"; children: React.ReactNode; className?: string }) {
  const t = {
    warn: "bg-warn-soft text-warn-ink",
    brand: "bg-brand text-white",
    ok: "bg-ok-soft text-ok-ink",
    neutral: "bg-chip text-ink",
    ink: "bg-ink text-white",
  }[tone];
  return <div className={cn("px-3 py-2.5 text-[13px] leading-snug", t, className)}>{children}</div>;
}

export function Empty({ title, children, className }: { title: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1 border-[1.5px] border-dashed border-edge p-4", className)}>
      <div className="display text-[20px] text-faint">{title}</div>
      {children && <div className="text-[13px] text-muted">{children}</div>}
    </div>
  );
}

/* ───────── tables (desktop) ───────── */

export function Table({ cols, head, children, className }: { cols: string; head: React.ReactNode[]; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("border border-line bg-white", className)}>
      <div className="grid items-center gap-3 border-b border-line px-4 py-2.5 label" style={{ gridTemplateColumns: cols, fontSize: 10.5 }}>
        {head.map((h, i) => (
          <span key={i}>{h}</span>
        ))}
      </div>
      {children}
    </div>
  );
}
export function TR({ cols, children, className, style }: { cols: string; children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={cn("grid items-center gap-3 border-b border-hair px-4 py-3 last:border-b-0", className)} style={{ gridTemplateColumns: cols, ...style }}>
      {children}
    </div>
  );
}

/* ───────── brand ───────── */

export function Logo({ className, white, width }: { className?: string; white?: boolean; width?: number | string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/fh-logo-600.png"
      alt="Full House"
      className={cn("block h-auto", className)}
      style={{ width, filter: white ? "brightness(0) invert(1)" : undefined }}
    />
  );
}
