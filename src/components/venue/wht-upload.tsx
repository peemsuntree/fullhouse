"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { uploadWhtCert } from "@/server/actions/venue";

/** "↑ Upload 50 ทวิ" — photo or PDF of the venue's 3% withholding certificate. */
export function WhtUpload({ invoiceId, label, className }: { invoiceId: string; label: string; className?: string }) {
  const t = useT();
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex flex-col">
      <button type="button" disabled={pending} onClick={() => ref.current?.click()} className={cn("font-semibold text-brand", className)}>
        {pending ? t("กำลังอัปโหลด…", "Uploading…") : label}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const fd = new FormData();
          fd.set("invoiceId", invoiceId);
          fd.set("file", f);
          setErr(null);
          start(async () => {
            const r = await uploadWhtCert(fd);
            if (r && "error" in r) setErr(r.error);
            else router.refresh();
          });
          e.target.value = "";
        }}
      />
      {err && <span className="px-2 pb-1 text-[11px] font-semibold text-brand">{err}</span>}
    </div>
  );
}
