"use client";
import { useActionState } from "react";
import { useT } from "@/lib/i18n/client";
import { requestPasswordReset, type ForgotState } from "./actions";

export function ForgotForm() {
  const t = useT();
  const [state, action, pending] = useActionState<ForgotState, FormData>(requestPasswordReset, undefined);
  if (state?.sent)
    return (
      <div className="flex flex-col gap-2 border border-line bg-white p-4">
        <div className="display text-[28px] leading-none">{t("เช็คอีเมลของคุณ", "CHECK YOUR EMAIL")}</div>
        <div className="text-[14px] leading-snug text-muted">
          {t(
            "ถ้ามีบัญชีที่ใช้อีเมลนี้ เราส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว · ลิงก์ใช้ได้ 1 ชั่วโมง",
            "If that email has an account, we sent a link to set a new password. It works for 1 hour.",
          )}
        </div>
      </div>
    );
  return (
    <form action={action} className="flex flex-col gap-2">
      <input
        name="email"
        type="email"
        autoComplete="email"
        required
        placeholder="you@email.com"
        className="h-[50px] w-full border-[1.5px] border-edge bg-white px-3.5 text-[15px] text-ink outline-none placeholder:text-faint focus:border-ink"
      />
      {state?.error && <div className="bg-brand-soft px-3 py-2 text-[13px] font-semibold text-brand">{state.error}</div>}
      <button disabled={pending} className="display h-[54px] w-full bg-brand text-[20px] text-white disabled:opacity-60">
        {pending ? "…" : t("ส่งลิงก์ · SEND LINK", "SEND LINK")}
      </button>
    </form>
  );
}
