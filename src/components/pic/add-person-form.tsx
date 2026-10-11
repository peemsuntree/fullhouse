"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { normalizeHandle } from "@/lib/handles";
import { cn } from "@/lib/cn";
import { followersTyping } from "@/lib/money";
import { addPersonAction, checkHandleAction, type HandleCheck } from "@/server/actions/pic";

/**
 * P8 · Add person: IG handle normalised live, duplicate check on IG, blacklist
 * match → refused and sent to a founder. No ID / bank — the KOL uploads those
 * during onboarding (optional email invite).
 */
export function AddPersonForm({ openHrefBase, closeHref, types, phone }: { openHrefBase: string; closeHref: string; types: string[]; phone?: boolean }) {
  const openHref = (id: string) => openHrefBase.replace("__ID__", id);
  const t = useT();
  const router = useRouter();
  const [ig, setIg] = useState("");
  const [check, setCheck] = useState<HandleCheck | null>(null);
  const [previews, setPreviews] = useState<(string | null)[]>([null, null, null]);
  const [invite, setInvite] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; inviteLink: string | null } | null>(null);
  const [pending, start] = useTransition();
  const norm = normalizeHandle(ig);

  useEffect(() => {
    if (!norm) return;
    let live = true;
    const h = setTimeout(async () => {
      const r = await checkHandleAction(norm).catch(() => null);
      if (live) setCheck(r);
    }, 250);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [norm]);

  const dup = check?.handle === norm ? check.duplicate : null;
  const blocked = check?.handle === norm && check.blocked;
  const canSubmit = !!norm && !dup && !pending;

  const submit = (form: FormData) => {
    setErr(null);
    form.set("igHandle", ig);
    form.set("invite", invite ? "1" : "0");
    start(async () => {
      const r = await addPersonAction(form);
      if ("error" in r && r.error) {
        setErr(r.error);
        return;
      }
      if ("id" in r) {
        setDone({ id: r.id, inviteLink: r.inviteLink });
        router.refresh();
      }
    });
  };

  if (done) {
    const link = done.inviteLink ? `${window.location.origin}${done.inviteLink}` : null;
    return (
      <div className="flex flex-col gap-3">
        <div className="bg-ok-soft px-3 py-2.5 text-[14px] text-ok-ink">✓ {t("เพิ่มแล้ว · สถานะ New", "Added · status New")}</div>
        {link && (
          <div className="flex flex-col gap-1.5">
            <span className="label" style={{ fontSize: 10 }}>
              {t("ลิงก์คำเชิญ onboarding", "ONBOARDING INVITE LINK")}
            </span>
            <input readOnly value={link} onFocus={(e) => e.target.select()} className="h-10 border border-edge px-2.5 font-mono text-[11px]" />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setDone(null);
              setIg("");
              setPreviews([null, null, null]);
            }}
            className="h-[46px] border-[1.5px] border-edge bg-white text-[14px] font-semibold"
          >
            {t("+ เพิ่มอีกคน", "+ Add another")}
          </button>
          <Link href={openHref(done.id)} className="flex h-[46px] items-center justify-center bg-ink text-[14px] font-bold text-white">
            {t("เปิดโปรไฟล์ →", "Open profile →")}
          </Link>
        </div>
      </div>
    );
  }

  const field = (name: string, label: string, opts: { placeholder?: string; type?: string; list?: string; mono?: boolean } = {}) => (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="label" style={{ fontSize: phone ? 11 : 10 }}>
        {label}
      </span>
      <input
        name={name}
        type={opts.type}
        list={opts.list}
        placeholder={opts.placeholder}
        inputMode={name === "followers" ? "numeric" : undefined}
        onChange={name === "followers" ? (e) => (e.currentTarget.value = followersTyping(e.currentTarget.value)) : undefined}
        className={cn("w-full min-w-0 border border-edge bg-white px-3 outline-none focus:border-ink", phone ? "h-12 text-[15px]" : "h-10 text-[13px]", opts.mono && "font-mono")}
      />
    </label>
  );

  return (
    <form action={submit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="label" style={{ fontSize: phone ? 11 : 10 }}>
          IG HANDLE
        </span>
        <div className={cn("flex items-center border-2 border-ink bg-white px-3", phone ? "h-[52px]" : "h-[46px]")}>
          <input
            value={ig}
            onChange={(e) => setIg(e.target.value)}
            placeholder={t("instagram.com/… หรือ @handle", "instagram.com/… or @handle")}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent font-mono text-[14px] font-medium outline-none"
          />
        </div>
        <span className="font-mono text-[11px] font-medium text-muted">
          {t("บันทึกเป็น", "Saved as")}: <b className="text-ink">{norm || "—"}</b>
        </span>
      </div>
      {dup && (
        <div className="flex items-center justify-between gap-2.5 bg-warn-soft px-3 py-2.5 text-[13px] text-warn-ink">
          <span>
            {t("มีในระบบแล้ว", "Already in the roster")}: <b>{dup.nickname}</b> · @{dup.igHandle} · {t("ห้ามซ้ำ", "no duplicates")}
          </span>
          <Link href={openHref(dup.id)} className="shrink-0 font-mono text-[11px] font-semibold text-brand">
            {t("เปิด →", "OPEN →")}
          </Link>
        </div>
      )}
      {blocked && <div className="bg-brand-soft px-3 py-2.5 text-[13px] text-brand">{t("ตรงกับคนที่ถูกระงับ — ส่งให้ผู้ก่อตั้งตรวจ", "Matches a blacklisted person — goes to a founder to review")}</div>}
      <div className={cn("grid gap-2", phone ? "grid-cols-1 gap-3" : "grid-cols-2")}>
        {field("nickname", "NICKNAME", { placeholder: t("ชื่อเล่น", "nickname") })}
        <label className="flex min-w-0 flex-col gap-1">
          <span className="label" style={{ fontSize: phone ? 11 : 10 }}>
            LIST
          </span>
          <select name="list" defaultValue="kol" className={cn("w-full border border-edge bg-white px-2.5 outline-none focus:border-ink", phone ? "h-12 text-[15px]" : "h-10 text-[13px]")}>
            <option value="kol">KOL</option>
            <option value="main">Main</option>
            <option value="ff">F&amp;F</option>
            <option value="reserve">Reserve</option>
          </select>
        </label>
        {field("type", "TYPE", { placeholder: "Model", list: "pic-add-types" })}
        {field("subtype", "SUBTYPE", { placeholder: "Fashion" })}
        {field("followers", "FOLLOWERS", { placeholder: t("เช่น 88,213", "e.g. 88,213"), mono: true })}
        {field("phone", t("เบอร์", "PHONE"), { type: "tel", placeholder: "08x-xxx-xxxx" })}
        <div className={cn(!phone && "col-span-2")}>{field("email", t("EMAIL สำหรับคำเชิญ", "EMAIL FOR THE INVITE"), { type: "email", placeholder: "name@email.com" })}</div>
        <datalist id="pic-add-types">
          {types.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {[0, 1, 2].map((i) => (
          <label
            key={i}
            className="relative flex aspect-[3/4] cursor-pointer items-center justify-center overflow-hidden border-[1.5px] border-dashed border-edge bg-white text-[12px] text-muted"
          >
            {previews[i] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previews[i]!} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              t(`+ รูป ${i + 1}`, `+ photo ${i + 1}`)
            )}
            <input
              type="file"
              name="photos"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setPreviews((p) => p.map((x, j) => (j === i ? (file ? URL.createObjectURL(file) : null) : x)));
              }}
            />
          </label>
        ))}
      </div>
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} className="h-[18px] w-[18px] accent-[#141111]" />
        {t("ส่งคำเชิญให้ KOL ทำ onboarding ทางอีเมล", "Invite the KOL to onboard by email")}
      </label>
      <p className="text-[12px] leading-normal text-muted">
        {t("ไม่ต้องกรอกบัตรหรือบัญชี — KOL อัปโหลดสำเนาบัตรและสมุดบัญชีเองตอน onboarding", "No ID or bank details here — the KOL uploads them during onboarding")}
      </p>
      {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
      <div className={cn("grid gap-2", phone ? "grid-cols-1" : "grid-cols-[1fr_2fr]")}>
        {!phone && (
          <Link href={closeHref} className="flex h-[46px] items-center justify-center border-[1.5px] border-edge bg-white text-[14px] font-semibold">
            {t("ยกเลิก", "Cancel")}
          </Link>
        )}
        <button type="submit" disabled={!canSubmit} className={cn("bg-brand font-bold text-white disabled:bg-edge", phone ? "h-14 text-[16px]" : "h-[46px] text-[15px]")}>
          {pending ? "…" : invite ? t("เพิ่ม + ส่งคำเชิญ onboarding", "Add + send onboarding invite") : t("เพิ่ม · สถานะ New", "Add · status New")}
        </button>
      </div>
    </form>
  );
}
