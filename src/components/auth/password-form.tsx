"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { signInWithPassword, type AuthState } from "@/server/actions/auth";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";

/** Email + password fields (S1). `tone` = on red (main) or on white (staff). */
export function PasswordForm({ staff, tone }: { staff?: boolean; tone: "onRed" | "onWhite" }) {
  const t = useT();
  const [state, action, pending] = useActionState<AuthState, FormData>(signInWithPassword, undefined);
  const [show, setShow] = useState(false);
  const field = cn(
    "h-[50px] w-full bg-white px-3.5 text-[15px] text-ink outline-none placeholder:text-faint",
    tone === "onWhite" && "border-[1.5px] border-edge focus:border-ink",
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      {staff && <input type="hidden" name="staff" value="1" />}
      <input name="email" type="email" autoComplete="email" required placeholder={staff ? "you@fullhouse.agency" : t("อีเมล · you@email.com", "you@email.com")} className={field} />
      <div className="relative">
        <input name="password" type={show ? "text" : "password"} autoComplete="current-password" required placeholder={t("รหัสผ่าน · Password", "Password")} className={cn(field, "pr-16")} />
        <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] font-semibold text-muted">
          {show ? t("ซ่อน", "Hide") : t("แสดง", "Show")}
        </button>
      </div>
      <div className="flex justify-end">
        <Link href="/forgot" className={cn("text-[13px] font-semibold", tone === "onWhite" ? "text-brand" : "text-white")}>
          {t("ลืมรหัสผ่าน? · Forgot?", "Forgot password?")}
        </Link>
      </div>
      {state?.error && (
        <div className={cn("px-3 py-2 text-[13px] font-semibold", tone === "onRed" ? "bg-white text-brand" : "bg-brand-soft text-brand")}>{state.error}</div>
      )}
      <button
        disabled={pending}
        className={cn(
          "h-[54px] w-full disabled:opacity-60",
          tone === "onRed" ? "bg-ink text-[17px] font-bold text-white" : "display bg-brand text-[20px] text-white",
        )}
      >
        {pending ? "…" : tone === "onRed" ? t("เข้าสู่ระบบ · SIGN IN", "SIGN IN") : t("SIGN IN · เข้าสู่ระบบ", "SIGN IN")}
      </button>
    </form>
  );
}
