"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { changeTeamRole, inviteTeamMember, removeTeamMember, revokeInvite } from "@/server/actions/venue";

type Role = "owner" | "manager" | "front_of_house";
export type TeamMember = { id: string; name: string; email: string; role: Role; status: string; you: boolean; invite?: boolean; expires?: string };

const ROLE_STYLE: Record<Role, string> = {
  owner: "border-brand text-brand",
  manager: "border-ink text-ink",
  front_of_house: "border-edge text-muted",
};

/** V9 — venue team (owner manages; managers see the list read-only). */
export function TeamManager({ members, canManage }: { members: TeamMember[]; canManage: boolean }) {
  const t = useT();
  const router = useRouter();
  const roleLabel = (r: Role) => ({ owner: t("เจ้าของ", "OWNER"), manager: t("ผู้จัดการ", "MANAGER"), front_of_house: t("หน้าร้าน", "FRONT OF HOUSE") })[r];
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState<{ email: string; name: string; role: Role }>({ email: "", name: "", role: "manager" });
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const run = (fn: () => Promise<unknown>, after?: (r: unknown) => void) => {
    setErr(null);
    start(async () => {
      const r = (await fn()) as { error?: string } | undefined;
      if (r && typeof r === "object" && "error" in r && r.error) setErr(r.error);
      else {
        after?.(r);
        router.refresh();
      }
    });
  };

  const roleNote = {
    owner: t("ทุกอย่าง รวมถึงเชิญและลบผู้ใช้ของร้าน", "Everything, plus invite and remove venue users."),
    manager: t("ตั้งที่ว่าง เลือก KOL ให้คะแนน ดูใบแจ้งหนี้และรายงาน", "Set open slots, pick KOLs, rate nights, see invoices and reports."),
    front_of_house: t("รายชื่อแขกคืนนี้เท่านั้น: เช็กอิน เช็กเอาต์ ไม่มา ไม่เห็นราคา", "Tonight's guest list only: check in, check out, no-show. No prices."),
  }[form.role];

  const actions = (m: TeamMember) => {
    if (!canManage || m.you) return m.you ? <span className="text-[13px] text-faint">{t("คุณ", "You")}</span> : null;
    if (m.invite)
      return (
        <button type="button" disabled={pending} onClick={() => run(() => revokeInvite(m.id))} className="text-[13px] text-muted hover:text-brand">
          {t("ยกเลิกคำเชิญ", "Revoke")}
        </button>
      );
    return (
      <button
        type="button"
        disabled={pending}
        onClick={() => window.confirm(t(`ลบ ${m.name} ออกจากทีม?`, `Remove ${m.name} from your team?`)) && run(() => removeTeamMember(m.id))}
        className="text-[13px] text-muted hover:text-brand"
      >
        {t("ลบ", "Remove")}
      </button>
    );
  };
  const roleCell = (m: TeamMember) =>
    canManage && !m.you && !m.invite ? (
      <select
        value={m.role}
        disabled={pending}
        onChange={(e) => run(() => changeTeamRole(m.id, e.target.value))}
        className={cn("h-8 justify-self-start border bg-white px-1.5 font-mono text-[11px] font-semibold", ROLE_STYLE[m.role])}
        aria-label={t("บทบาท", "Role")}
      >
        <option value="owner">{roleLabel("owner")}</option>
        <option value="manager">{roleLabel("manager")}</option>
        <option value="front_of_house">{roleLabel("front_of_house")}</option>
      </select>
    ) : (
      <span className={cn("justify-self-start border px-2 py-1 font-mono text-[11px] font-semibold", ROLE_STYLE[m.role])}>{roleLabel(m.role)}</span>
    );

  return (
    <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start lg:gap-6">
      <div className="flex flex-col gap-3.5 lg:gap-[18px]">
        <div className="display text-[44px] leading-none lg:text-[56px]">{t("ทีมของคุณ", "YOUR TEAM")}</div>
        <div className="border border-line bg-white">
          {members.map((m) => (
            <div
              key={m.id}
              className="flex items-center gap-3 border-b border-hair px-3.5 py-3 last:border-b-0 lg:grid lg:grid-cols-[48px_minmax(0,1fr)_minmax(0,1fr)_170px_90px] lg:gap-4 lg:px-[18px]"
            >
              <div className={cn("display flex h-10 w-10 flex-none items-center justify-center text-[18px] text-white lg:h-11 lg:w-11 lg:text-[20px]", m.invite ? "bg-edge" : "bg-ink")}>
                {(m.name || m.email).charAt(0).toUpperCase()}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 lg:contents">
                <span className="truncate text-[15px] font-semibold">
                  {m.name}
                  {m.invite ? ` · ${t("ส่งคำเชิญแล้ว", "invite sent")}` : ""}
                </span>
                <span className="truncate font-mono text-[11px] font-medium text-muted lg:text-[12px]">{m.email}</span>
              </div>
              <div className="flex flex-none flex-col items-end gap-1 lg:contents">
                {roleCell(m)}
                <span className="lg:text-right">{actions(m)}</span>
              </div>
            </div>
          ))}
        </div>
        {!canManage && <span className="text-[13px] text-muted">{t("เฉพาะเจ้าของร้านที่เชิญหรือลบผู้ใช้ได้", "Only the venue owner can invite or remove people.")}</span>}
        {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
      </div>

      {canManage && (
        <form
          className="flex flex-col gap-3 border-2 border-ink bg-white p-3.5 lg:p-[18px]"
          onSubmit={(e) => {
            e.preventDefault();
            setLink(null);
            setCopied(false);
            run(
              () => inviteTeamMember({ email: form.email, name: form.name || undefined, role: form.role }),
              (r) => {
                setLink((r as { link: string }).link);
                setForm({ ...form, email: "", name: "" });
              },
            );
          }}
        >
          <span className="display text-[22px] lg:text-[26px]">{t("เชิญคนเข้าทีม", "INVITE SOMEONE")}</span>
          <input
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="name@email.com"
            className="h-[46px] border border-line px-3 text-[14px] outline-none placeholder:text-faint focus:border-ink"
          />
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder={t("ชื่อ (ไม่บังคับ)", "Name (optional)")}
            maxLength={80}
            className="h-[46px] border border-line px-3 text-[14px] outline-none placeholder:text-faint focus:border-ink"
          />
          <div className="grid grid-cols-3 border border-line">
            {(["owner", "manager", "front_of_house"] as Role[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setForm({ ...form, role: r })}
                className={cn("h-11 text-[13px] font-semibold", form.role === r ? "bg-ink text-white" : "bg-white text-ink")}
              >
                {r === "owner" ? t("เจ้าของ", "Owner") : r === "manager" ? t("ผู้จัดการ", "Manager") : t("หน้าร้าน", "Front of house")}
              </button>
            ))}
          </div>
          <span className="text-[12px] leading-normal text-muted lg:text-[13px]">{roleNote}</span>
          <button type="submit" disabled={pending} className="display h-[50px] bg-brand text-[18px] text-white">
            {pending ? "…" : t("ส่งคำเชิญ", "SEND INVITE")}
          </button>
          {link && (
            <div className="flex flex-col gap-2 bg-ok-soft p-3">
              <span className="text-[13px] font-semibold text-ok-ink">
                {t("สร้างลิงก์เชิญแล้ว — ส่งให้เขาทาง LINE หรืออีเมล ใช้ได้ 7 วัน", "Invite link ready — send it on LINE or email. It works for 7 days.")}
              </span>
              <div className="flex gap-2">
                <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 border border-line bg-white px-2 font-mono text-[11px]" />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      setCopied(true);
                    } catch {
                      setCopied(false);
                    }
                  }}
                  className="h-10 bg-ink px-3 text-[13px] font-semibold text-white"
                >
                  {copied ? t("คัดลอกแล้ว", "Copied") : t("คัดลอก", "Copy")}
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
