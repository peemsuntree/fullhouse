"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { acceptOffer, declineOffer, markNotificationsRead, undoOffer } from "@/server/actions/kol";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";

/** K2 offer buttons: รับงาน / ไม่ว่าง. */
export function OfferActions({ bookingId, answered, className }: { bookingId: string; answered?: "yes" | "no"; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState<"yes" | "no" | null>(answered ?? null);
  const [err, setErr] = useState<string | null>(null);
  const run = (yes: boolean) => {
    if (!yes && !window.confirm(t("แจ้ง PIC ว่าคืนนี้ไม่ว่าง?", "Tell your PIC you can't make it?"))) return;
    setErr(null);
    start(async () => {
      const r = yes ? await acceptOffer(bookingId) : await declineOffer(bookingId);
      if (r && typeof r === "object" && "error" in r) setErr(r.error);
      else {
        setDone(yes ? "yes" : "no");
        router.refresh();
      }
    });
  };
  if (done)
    return (
      <>
      {err && <div className="bg-brand-soft px-3.5 py-2 text-[12px] font-semibold text-brand">{err}</div>}
      <div className={cn("flex h-[54px] items-center justify-between px-3.5 text-[14px] font-bold", done === "yes" ? "bg-ok-soft text-ok-ink" : "bg-chip text-muted", className)}>
        {done === "yes" ? (
          <Link href={`/kol/bookings/${bookingId}`}>{t("✓ รับงานแล้ว · ดู brief →", "✓ Accepted · see brief →")}</Link>
        ) : (
          <span>{t("ไม่ว่าง · แจ้ง PIC แล้ว", "Not available · PIC told")}</span>
        )}
        <button
          type="button"
          disabled={pending}
          className="p-2 font-mono text-[10px] font-semibold disabled:opacity-50"
          onClick={() =>
            start(async () => {
              const r = await undoOffer(bookingId, done);
              if (r && typeof r === "object" && "error" in r) setErr(r.error);
              else {
                setDone(null);
                router.refresh();
              }
            })
          }
        >
          {pending ? "…" : "UNDO"}
        </button>
      </div>
      </>
    );
  return (
    <div className={className}>
      <div className="grid grid-cols-[1.5fr_1fr] border-t border-line">
        <button type="button" disabled={pending} onClick={() => run(true)} className="h-[54px] bg-brand text-[16px] font-bold text-white disabled:opacity-60">
          {pending ? "…" : t("รับงาน", "Accept")}
        </button>
        <button type="button" disabled={pending} onClick={() => run(false)} className="h-[54px] border-l border-line bg-white text-[16px] font-bold text-ink disabled:opacity-60">
          {t("ไม่ว่าง", "Can't go")}
        </button>
      </div>
      {err && <div className="bg-brand-soft px-3.5 py-2 text-[12px] font-semibold text-brand">{err}</div>}
    </div>
  );
}

/** Small action link-button (mark notifications read). */
export function KolActionLink({ children, className }: { kind: "read"; children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className={cn("disabled:opacity-50", className)}
      onClick={() =>
        start(async () => {
          await markNotificationsRead();
          router.refresh();
        })
      }
    >
      {pending ? "…" : children}
    </button>
  );
}
