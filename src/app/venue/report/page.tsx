import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { Empty } from "@/components/ui";
import { rangeLabel } from "@/components/venue/helpers";
import { cn } from "@/lib/cn";
import { getT } from "@/lib/i18n/server";
import { followersShort } from "@/lib/money";
import { addDays, fmtNight } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { requireVenueManager, str } from "../_lib/data";
import { pickWeek, weeklyReport } from "./data";

export const metadata = { title: "Weekly report" };

/** V8 — Weekly report (Mon–Sun): KOLs attended (KOL vs F&F), followers reached, content links, CSV. */
export default async function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireVenueManager();
  const sp = await searchParams;
  const { t, lang } = await getT("en");
  const { start, end, current } = pickWeek(str(sp.w));
  const r = await withAuth((tx) => weeklyReport(tx, u.venueId, start, end));
  const prev = addDays(start, -7);
  const next = addDays(start, 7);
  const label = `${t("สัปดาห์", "WEEK")} ${rangeLabel(start, end, lang).toUpperCase()}`;
  const arrows = (
    <span className="flex gap-1 font-mono text-[12px] font-medium">
      <Link href={`/venue/report?w=${prev}`} className="border border-edge bg-white px-2.5 py-1 text-ink" aria-label="Previous week">
        ‹
      </Link>
      {next <= current ? (
        <Link href={`/venue/report?w=${next}`} className="border border-edge bg-white px-2.5 py-1 text-ink" aria-label="Next week">
          ›
        </Link>
      ) : (
        <span className="border border-line px-2.5 py-1 text-faint">›</span>
      )}
    </span>
  );
  const csv = `/venue/report/csv?w=${start}`;
  const posts = [...r.posts].sort((a, b) => {
    const na = r.att.find((x) => x.id === a.bookingId)?.night ?? "";
    const nb = r.att.find((x) => x.id === b.bookingId)?.night ?? "";
    return na.localeCompare(nb);
  });
  const stat = (l: string, v: React.ReactNode, cls?: string) => (
    <div className={cn("flex flex-col gap-0.5 bg-white p-3 lg:p-[18px]", cls)}>
      <span className="font-mono text-[10px] font-medium text-muted">{l}</span>
      <span className="display text-[30px] lg:text-[44px]">{v}</span>
    </div>
  );

  return (
    <Page>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="label flex items-center gap-2">
            {label} <span className="hidden lg:inline">{arrows}</span>
          </div>
          <div className="display text-[44px] leading-none lg:text-[56px]">{t("รายงานรายสัปดาห์", "WEEKLY REPORT")}</div>
        </div>
        <span className="lg:hidden">{arrows}</span>
        <a href={csv} className="display hidden h-12 items-center bg-ink px-5 text-[18px] text-white lg:flex">
          {t("ดาวน์โหลด CSV", "DOWNLOAD CSV")}
        </a>
      </div>

      <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-[1.6fr_repeat(4,minmax(0,1fr))]">
        <div className="col-span-2 flex items-end justify-between gap-3 bg-brand p-3.5 text-white lg:col-span-1 lg:flex-col lg:items-start lg:justify-start lg:p-[18px]">
          <div>
            <div className="font-mono text-[10px] font-medium">{t("ผู้ติดตามที่เข้าถึง", "FOLLOWERS REACHED")}</div>
            <div className="display text-[56px] leading-[0.95] lg:text-[64px]">{followersShort(r.followers)}</div>
          </div>
          <span className="text-right text-[12px] lg:text-left">{t("ผลรวมผู้ติดตามของ KOL ที่มา", "sum of followers of KOLs who attended")}</span>
        </div>
        {stat(t("KOL ที่มา", "KOLS ATTENDED"), r.kolCount)}
        {stat(t("แขก F&F", "F&F GUESTS"), r.ffCount)}
        {stat(t("คืน", "NIGHTS"), r.nights)}
        {stat(
          t("โพสต์ที่ได้", "POSTS IN"),
          <>
            {r.postsIn}
            <span className="text-faint">/{r.kolCount}</span>
          </>,
        )}
      </div>

      <div className="flex flex-col gap-2 lg:gap-0 lg:border lg:border-line lg:bg-white">
        <div className="display text-[20px] lg:border-b lg:border-line lg:px-[18px] lg:py-3.5 lg:text-[24px]">{t("คอนเทนต์", "CONTENT")}</div>
        {posts.length === 0 ? (
          <Empty title={t("ยังไม่มีลิงก์คอนเทนต์", "No content links yet")} className="lg:m-[18px]">
            {t("ลิงก์โพสต์ของ KOL จะขึ้นที่นี่เมื่อส่งเข้ามา", "KOL post links show here once they're sent in.")}
          </Empty>
        ) : (
          <div className="border border-line bg-white lg:border-0">
            {posts.map((p) => {
              const b = r.att.find((x) => x.id === p.bookingId);
              const c = r.cards.get(p.personId);
              const short = p.url.replace(/^https?:\/\/(www\.)?/, "");
              return (
                <a
                  key={p.id}
                  href={p.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex items-center justify-between gap-2.5 border-b border-hair px-3.5 py-3 last:border-b-0 lg:grid lg:grid-cols-[160px_140px_minmax(0,1fr)_100px] lg:gap-4 lg:px-[18px]"
                >
                  <div className="flex min-w-0 flex-col gap-0.5 lg:contents">
                    <span className="text-[14px] font-semibold">
                      {c?.nickname ?? "—"}
                      <span className="font-normal text-muted lg:hidden"> · {b ? fmtNight(b.night, lang) : ""}</span>
                    </span>
                    <span className="hidden text-[14px] text-muted lg:block">{b ? fmtNight(b.night, lang) : ""}</span>
                    <span className="truncate font-mono text-[11px] font-medium text-muted lg:text-[12px]">{short}</span>
                  </div>
                  <span className="flex-none text-right font-mono text-[11px] font-semibold text-brand">{t("เปิด", "OPEN")} ↗</span>
                </a>
              );
            })}
          </div>
        )}
      </div>

      <a href={csv} className="display flex h-[52px] items-center justify-center bg-ink text-[18px] text-white lg:hidden">
        {t("ดาวน์โหลด CSV", "DOWNLOAD CSV")}
      </a>
    </Page>
  );
}
