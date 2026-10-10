"use client";
import { useActionState, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { resetPassword, type ResetState } from "./actions";

export function ResetForm({ token }: { token: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<ResetState, FormData>(resetPassword.bind(null, token), undefined);
  const [show, setShow] = useState(false);
  const field = "h-[50px] w-full border-[1.5px] border-edge bg-white px-3.5 text-[15px] text-ink outline-none placeholder:text-faint focus:border-ink";
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="relative">
        <input
          name="password"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          required
          minLength={8}
          placeholder={t("รหัสผ่านใหม่ · New password", "New password")}
          className={`${field} pr-16`}
        />
        <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] font-semibold text-muted">
          {show ? t("ซ่อน", "Hide") : t("แสดง", "Show")}
        </button>
      </div>
      <input
        name="confirm"
        type={show ? "text" : "password"}
        autoComplete="new-password"
        required
        placeholder={t("ยืนยันรหัสผ่าน · Confirm password", "Confirm password")}
        className={field}
      />
      <div className="font-mono text-[11px] font-medium text-muted">{t("8 ตัวขึ้นไป · มีตัวเลขอย่างน้อย 1 ตัว", "8+ CHARACTERS · ONE NUMBER")}</div>
      {state?.error && <div className="bg-brand-soft px-3 py-2 text-[13px] font-semibold text-brand">{state.error}</div>}
      <button disabled={pending} className="display h-[54px] w-full bg-brand text-[20px] text-white disabled:opacity-60">
        {pending ? "…" : t("ตั้งรหัสผ่าน · SAVE", "SAVE PASSWORD")}
      </button>
    </form>
  );
}
