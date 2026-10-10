"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addContentPost } from "@/server/actions/kol";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { UploadTile, type Uploaded } from "./upload";

/** K4 · one night missing a post link. */
export function ContentCard({ bookingId, venue, sub, hot }: { bookingId: string; venue: string; sub: string; hot?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [platform, setPlatform] = useState<"instagram" | "tiktok" | "">("");
  const [shot, setShot] = useState<Uploaded | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const detected = /tiktok/i.test(url) ? "tiktok" : /instagram|instagr\.am/i.test(url) ? "instagram" : "";
  const plat = detected || platform;
  const add = () => {
    if (!url.trim() || pending) return;
    setErr(null);
    start(async () => {
      const r = await addContentPost({ bookingId, url, platform: plat || "other", screenshotFileId: shot?.id ?? null });
      if (r?.error) setErr(r.error);
      else {
        setUrl("");
        setShot(null);
        router.refresh();
      }
    });
  };
  return (
    <div className={cn("flex flex-col gap-2.5 bg-white p-3.5", hot ? "border-2 border-brand" : "border border-line")}>
      <div className="flex justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="display truncate text-[24px] leading-none">{venue}</span>
          <span className="text-[12px] text-muted">{sub}</span>
        </div>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-brand">{t("ค้างส่ง", "MISSING")}</span>
      </div>
      <div className="flex gap-1.5">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          placeholder={t("วางลิงก์โพสต์", "Paste the post link")}
          className="h-12 min-w-0 flex-1 border border-edge bg-paper px-3 font-mono text-[13px] font-medium outline-none placeholder:font-sans placeholder:text-[14px] placeholder:text-faint focus:border-ink"
        />
        <button type="button" onClick={add} disabled={!url.trim() || pending} className={cn("h-12 w-[72px] shrink-0 font-bold text-white", url.trim() ? "bg-brand" : "bg-ink")}>
          {pending ? "…" : t("เพิ่ม", "Add")}
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {(["instagram", "tiktok"] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPlatform(p)}
            className={cn("border px-2.5 py-1.5 text-[12px]", plat === p ? "border-ink bg-ink text-white" : "border-edge")}
          >
            {p === "instagram" ? "Instagram" : "TikTok"}
          </button>
        ))}
        <UploadTile kind="content" onUploaded={setShot} onError={setErr} className={cn("border px-2.5 py-1.5 text-[12px]", shot ? "border-ok text-ok-ink" : "border-edge")}>
          {({ busy }) => <span>{busy ? "…" : shot ? t("✓ แนบภาพหน้าจอแล้ว", "✓ Screenshot added") : t("+ แนบภาพหน้าจอ", "+ Add screenshot")}</span>}
        </UploadTile>
      </div>
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
    </div>
  );
}
