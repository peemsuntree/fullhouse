"use client";
import { useId, useState } from "react";
import { uploadKolFile } from "@/server/actions/kol";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";

export type Uploaded = { id: string; url: string | null; name?: string | null; size?: number | null; pdf?: boolean };

/** Shrink phone photos before upload (long edge 1800px, JPEG) so several fit one request. */
async function shrink(file: File, max = 1800): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 2_500_000 && file.type !== "image/heic") return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export async function uploadFile(file: File, kind: string): Promise<Uploaded | { error: string }> {
  const f = await shrink(file);
  const fd = new FormData();
  fd.set("file", f);
  fd.set("kind", kind);
  const r = await uploadKolFile(fd);
  if ("error" in r) return r;
  return { id: r.id, url: r.url, name: file.name, size: f.size, pdf: f.type === "application/pdf" };
}

export function fmtSize(n?: number | null) {
  if (!n) return "";
  return n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`;
}

/**
 * A tap-to-upload tile. Renders `children(state)` inside a <label> that opens
 * the camera / file picker; uploads right away and reports the file id.
 */
export function UploadTile({
  kind,
  accept = "image/*",
  onUploaded,
  onError,
  className,
  style,
  children,
  disabled,
}: {
  kind: string;
  accept?: string;
  onUploaded: (f: Uploaded) => void;
  onError?: (e: string) => void;
  className?: string;
  style?: React.CSSProperties;
  children: (s: { busy: boolean; error: string | null }) => React.ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <label htmlFor={id} className={cn("relative cursor-pointer", disabled && "pointer-events-none opacity-50", className)} style={style}>
      <input
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        disabled={disabled || busy}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          setError(null);
          try {
            const r = await uploadFile(file, kind);
            if ("error" in r) {
              setError(r.error);
              onError?.(r.error);
            } else onUploaded(r);
          } catch {
            const m = t("อัปโหลดไม่สำเร็จ ลองใหม่", "Upload failed — try again");
            setError(m);
            onError?.(m);
          } finally {
            setBusy(false);
          }
        }}
      />
      {children({ busy, error })}
    </label>
  );
}

/** Grid of photos with remove buttons + an add tile (K0, K1 step 2, K7). */
export function PhotoGrid({
  kind = "person_photo",
  value,
  onChange,
  max = 8,
  cols = 4,
}: {
  kind?: string;
  value: Uploaded[];
  onChange: (v: Uploaded[]) => void;
  max?: number;
  cols?: number;
}) {
  const t = useT();
  const [err, setErr] = useState<string | null>(null);
  const tiles = Math.max(cols, value.length + (value.length < max ? 1 : 0));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
        {Array.from({ length: tiles }).map((_, i) => {
          const p = value[i];
          if (p)
            return (
              <div key={p.id} className="relative aspect-[3/4] overflow-hidden border border-line bg-white">
                {p.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <div className="stripes absolute inset-0" />
                )}
                <button
                  type="button"
                  onClick={() => onChange(value.filter((x) => x.id !== p.id))}
                  className="absolute right-0 top-0 flex h-7 w-7 items-center justify-center bg-ink/80 text-[13px] text-white"
                  aria-label={t("ลบรูป", "Remove photo")}
                >
                  ✕
                </button>
                {i === 0 && <span className="absolute bottom-0 left-0 bg-ink px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white">{t("รูปหลัก", "MAIN")}</span>}
              </div>
            );
          if (i === value.length && value.length < max)
            return (
              <UploadTile
                key="add"
                kind={kind}
                onUploaded={(f) => {
                  setErr(null);
                  onChange([...value, f]);
                }}
                onError={setErr}
                className="flex aspect-[3/4] items-center justify-center border-[1.5px] border-dashed border-edge bg-white text-[12px] text-muted"
              >
                {({ busy }) => <span>{busy ? "…" : t("+ รูป", "+ Photo")}</span>}
              </UploadTile>
            );
          return <div key={`e${i}`} className="aspect-[3/4] border-[1.5px] border-dashed border-line bg-white/60" />;
        })}
      </div>
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
    </div>
  );
}
