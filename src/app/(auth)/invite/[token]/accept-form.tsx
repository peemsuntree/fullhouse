"use client";
import { useActionState, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { acceptInvite, type AcceptState } from "./actions";

/** S2 password fields: create + confirm (8+ characters, one number). */
export function AcceptForm({ token, joinLabel }: { token: string; joinLabel: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptInvite.bind(null, token), undefined);
  const [show, setShow] = useState(false);
  const field = "h-[50px] w-full bg-white px-3.5 text-[15px] text-ink outline-none placeholder:text-faint";
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="relative">
        <input
          name="password"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          required
          minLength={8}
          placeholder={t("ตั้งรหัสผ่าน · Create password", "Create password")}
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
      <div className="font-mono text-[11px] font-medium">{t("8 ตัวขึ้นไป · มีตัวเลขอย่างน้อย 1 ตัว", "8+ CHARACTERS · ONE NUMBER")}</div>
      {state?.error && <div className="bg-white px-3 py-2 text-[13px] font-semibold text-brand">{state.error}</div>}
      <button disabled={pending} className="display mt-1 h-14 w-full bg-ink text-[22px] text-white disabled:opacity-60">
        {pending ? "…" : joinLabel}
      </button>
    </form>
  );
}
