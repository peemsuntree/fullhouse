"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Photo } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { saveIncident } from "@/server/actions/pic";

export type IncidentOption = {
  bookingId: string;
  nickname: string;
  photo: string | null;
  label: string;
  sub: string;
  tonight: boolean;
};

const KINDS = [
  { k: "lateness", th: "สาย", en: "LATENESS" },
  { k: "conduct", th: "พฤติกรรม", en: "CONDUCT" },
  { k: "safety", th: "ความปลอดภัย", en: "SAFETY" },
] as const;

/** P5 · Incident note — person, night/venue, kind, note. Only the Full House team sees it. */
export function IncidentForm({ options, initial, afterSave, phone }: { options: IncidentOption[]; initial?: string; afterSave?: string; phone?: boolean }) {
  const t = useT();
  const router = useRouter();
  const start0 = options.find((o) => o.bookingId === initial) ?? null;
  const [person, setPerson] = useState<string>(start0?.nickname ?? "");
  const [bookingId, setBookingId] = useState<string>(start0?.bookingId ?? "");
  const [kind, setKind] = useState<(typeof KINDS)[number]["k"]>("lateness");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();

  const people = useMemo(() => {
    const seen = new Map<string, IncidentOption>();
    for (const o of options) if (!seen.has(o.nickname)) seen.set(o.nickname, o);
    return [...seen.values()].sort((a, b) => Number(b.tonight) - Number(a.tonight) || a.nickname.localeCompare(b.nickname));
  }, [options]);
  const nights = options.filter((o) => o.nickname === person);
  const sel = options.find((o) => o.bookingId === bookingId) ?? null;

  const save = () => {
    setErr(null);
    start(async () => {
      const r = await saveIncident({ bookingId, kind, note });
      if (r && "error" in r && r.error) {
        setErr(r.error);
        return;
      }
      setOk(true);
      setNote("");
      if (afterSave) router.push(afterSave);
      else router.refresh();
    });
  };

  const selectCls = "h-12 w-full appearance-none border border-edge bg-white px-3 text-[14px] outline-none focus:border-ink";

  return (
    <div className="flex flex-col gap-4">
      <div className={cn("grid gap-2.5", !phone && "lg:grid-cols-2")}>
        <label className="flex flex-col gap-1.5">
          <span className="label">{t("บุคคล", "PERSON")}</span>
          <div className="flex items-center gap-2.5 border border-edge bg-white pl-2.5">
            <Photo src={sel?.photo ?? people.find((p) => p.nickname === person)?.photo} className="h-[30px] w-[30px] shrink-0" />
            <select
              value={person}
              onChange={(e) => {
                setPerson(e.target.value);
                const first = options.find((o) => o.nickname === e.target.value);
                setBookingId(first?.bookingId ?? "");
                setOk(false);
              }}
              className="display h-12 min-w-0 flex-1 appearance-none bg-transparent pr-2 text-[20px] outline-none"
            >
              <option value="">{t("เลือกคน", "Pick a person")}</option>
              {people.map((p) => (
                <option key={p.nickname} value={p.nickname}>
                  {p.nickname}
                </option>
              ))}
            </select>
          </div>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="label">{t("คืน · ร้าน", "NIGHT · VENUE")}</span>
          <select value={bookingId} onChange={(e) => setBookingId(e.target.value)} className={selectCls} disabled={!person}>
            {!person && <option value="">—</option>}
            {nights.map((o) => (
              <option key={o.bookingId} value={o.bookingId}>
                {o.label} · {o.sub}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="label">{t("ประเภท", "KIND")}</span>
        <div className="grid grid-cols-3 gap-1.5">
          {KINDS.map((k) => (
            <button
              key={k.k}
              type="button"
              onClick={() => setKind(k.k)}
              className={cn(
                "flex h-[60px] flex-col items-center justify-center gap-0.5 border-[1.5px] lg:h-[60px]",
                kind === k.k ? "border-ink bg-ink text-white" : "border-line bg-white text-ink",
              )}
            >
              <span className="text-[15px] font-bold">{t(k.th, k.en.charAt(0) + k.en.slice(1).toLowerCase())}</span>
              <span className="font-mono text-[10px] font-medium">{k.en}</span>
            </button>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="label">{t("รายละเอียด", "DETAILS")}</span>
        <textarea
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setOk(false);
          }}
          placeholder={t("เช่น มาช้า 19 นาที แจ้งว่ารถติด ไม่ได้แจ้งล่วงหน้า", "e.g. 19 min late, traffic, didn't tell us ahead")}
          className="min-h-[130px] border border-line bg-white p-3 text-[15px] leading-normal outline-none focus:border-ink"
        />
      </label>
      {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
      {ok && <span className="bg-ok-soft px-3 py-2 text-[13px] text-ok-ink">✓ {t("บันทึกแล้ว", "Saved")}</span>}
      <div className={cn("flex items-center justify-between gap-3", phone && "flex-col items-stretch")}>
        <span className="text-[12px] text-muted">{t("เห็นเฉพาะทีม Full House · ร้านและ KOL ไม่เห็น", "Only the Full House team sees this · not the venue or the KOL")}</span>
        <button
          type="button"
          disabled={pending || !bookingId || note.trim().length < 3}
          onClick={save}
          className={cn("bg-ink font-bold text-white disabled:opacity-40", phone ? "h-14 text-[17px]" : "h-[50px] px-7 text-[16px]")}
        >
          {pending ? "…" : t("บันทึก", "Save")}
        </button>
      </div>
    </div>
  );
}
