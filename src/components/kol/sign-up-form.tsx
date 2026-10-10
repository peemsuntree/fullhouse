"use client";
import { useActionState, useState } from "react";
import { kolSignUp } from "@/server/actions/kol";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";

/** KOL self sign-up: email + password → pending applicant → K0. */
export function SignUpForm() {
  const t = useT();
  const [state, action, pending] = useActionState(kolSignUp, undefined);
  const [show, setShow] = useState(false);
  const [terms, setTerms] = useState(false);
  const field = "h-[50px] w-full bg-white px-3.5 text-[15px] text-ink outline-none placeholder:text-faint";
  return (
    <form action={action} className="flex flex-col gap-2">
      <input name="email" type="email" autoComplete="email" required placeholder={t("อีเมล · you@email.com", "you@email.com")} className={field} />
      <div className="relative">
        <input
          name="password"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          required
          minLength={8}
          placeholder={t("ตั้งรหัสผ่าน · Password", "Create a password")}
          className={cn(field, "pr-16")}
        />
        <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] font-semibold text-muted">
          {show ? t("ซ่อน", "Hide") : t("แสดง", "Show")}
        </button>
      </div>
      <span className="font-mono text-[11px] font-medium">{t("8 ตัวอักษรขึ้นไป · มีตัวเลขอย่างน้อย 1 ตัว", "8+ CHARACTERS · ONE NUMBER")}</span>
      <label className="mt-1 flex cursor-pointer items-start gap-2.5 text-[13px] leading-normal">
        <input type="checkbox" name="terms" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="sr-only" />
        <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center text-[12px]", terms ? "bg-ink text-white" : "border-[1.5px] border-white bg-transparent")}>
          {terms ? "✓" : ""}
        </span>
        {t(
          "ฉันอายุ 20 ปีขึ้นไป และยอมรับให้ Full House เก็บอีเมลนี้เพื่อสร้างบัญชีและพิจารณาใบสมัคร",
          "I'm 20 or older and agree that Full House keeps this email to create my account and review my application",
        )}
      </label>
      {state?.error && <div className="bg-white px-3 py-2 text-[13px] font-semibold text-brand">{state.error}</div>}
      <button disabled={pending || !terms} className="mt-1 h-[54px] w-full bg-ink text-[17px] font-bold text-white disabled:opacity-60">
        {pending ? "…" : t("สร้างบัญชี · ไปกรอกใบสมัคร →", "CREATE ACCOUNT →")}
      </button>
    </form>
  );
}
