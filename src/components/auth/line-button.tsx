import { cn } from "@/lib/cn";

/** The LINE button — the only way KOLs sign up and sign in. Plain link, or a submit button inside a form. */
export function LineButton({ label, href = "/api/auth/line", submit, className }: { label: string; href?: string; submit?: boolean; className?: string }) {
  const cls = cn("flex h-[56px] w-full items-center justify-center gap-2.5 bg-line-app text-[16px] font-bold text-white", className);
  const body = (
    <>
      <span className="flex h-5 w-[28px] items-center justify-center bg-white font-mono text-[8px] font-bold text-line-app">LINE</span>
      {label}
    </>
  );
  return submit ? (
    <button className={cls}>{body}</button>
  ) : (
    <a href={href} className={cls}>
      {body}
    </a>
  );
}
