"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/ui/client";
import { acceptKolNotice } from "@/server/actions/kol";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";

/** Key points of the KOL Notice (shown in onboarding step 6, the home banner and K7). */
export function NoticePoints({ version }: { version: string }) {
  const t = useT();
  const pts = [
    t("Full House จัดงานระหว่างคุณกับร้าน · คุณไม่ใช่พนักงานของร้านหรือของ Full House", "Full House arranges nights between you and venues · you're not an employee of either"),
    t(
      "ค่าตอบแทนจ่ายหลังจบแต่ละคืน (หลังล็อกคืน 04:00) · หัก ณ ที่จ่าย 3% และออกหนังสือ 50 ทวิ ทุกครั้งที่โอน",
      "You're paid after each night (once it locks at 04:00) · 3% withholding tax, with a 50 ทวิ certificate for every transfer",
    ),
    t("เช็คอินตามเวลา · สายเกิน 15 นาที อาจถูกลดค่าตอบแทน · ไม่มาตามนัดไม่ได้รับค่าตอบแทน", "Check in on time · more than 15 minutes late may reduce your pay · no-shows are not paid"),
    t("ทุกคนที่มาด้วยนับเป็น 1 ช่องของร้าน · คนที่มาด้วยไม่ได้รับค่าตอบแทน เว้นแต่ PIC ตกลงไว้", "Everyone you bring takes one venue slot · guests aren't paid unless your PIC agreed"),
    t(
      "ร้านเห็นรูป ชื่อเล่น ประเภท และผู้ติดตาม · เห็น IG หลังยืนยันงาน · ร้านไม่เห็นข้อมูลรับเงินหรือเอกสารของคุณ",
      "Venues see your photos, nickname, type and followers · your IG after a booking is confirmed · never your payment details or documents",
    ),
    t("แท็กร้านและ @fullhouse.agency ในโพสต์ แล้วส่งลิงก์ในแอป", "Tag the venue and @fullhouse.agency, then send the link in the app"),
  ];
  return (
    <div className="flex flex-col border border-line bg-white">
      <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
        <span className="text-[14px] font-bold">KOL Notice</span>
        <span className="font-mono text-[11px] font-medium text-muted">v{version}</span>
      </div>
      <ol className="flex flex-col">
        {pts.map((p, i) => (
          <li key={i} className="flex gap-2.5 border-b border-hair px-3.5 py-2.5 text-[13px] leading-normal last:border-b-0">
            <span className="font-mono text-[11px] font-semibold text-brand">{String(i + 1).padStart(2, "0")}</span>
            <span>{p}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** "Read and accept" → sheet with the notice → accept. */
export function NoticeAccept({ version, label, className }: { version: string; label: React.ReactNode; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn(className)}>
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("KOL NOTICE ฉบับใหม่", "NEW KOL NOTICE")}>
        <div className="flex flex-col gap-3 text-left text-[14px] font-normal text-ink">
          <NoticePoints version={version} />
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await acceptKolNotice();
                setOpen(false);
                router.refresh();
              })
            }
            className="h-[54px] bg-brand text-[16px] font-bold text-white disabled:opacity-60"
          >
            {pending ? "…" : t("อ่านแล้ว · ยอมรับ", "I've read it · accept")}
          </button>
        </div>
      </Sheet>
    </>
  );
}
