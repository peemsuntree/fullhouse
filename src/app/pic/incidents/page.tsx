import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { Badge, Display, Empty, type Tone } from "@/components/ui";
import { PageHeader } from "@/components/shell/page-header";
import { IncidentForm } from "@/components/pic/incident-form";
import { getT } from "@/lib/i18n/server";
import { fmtNight } from "@/lib/time";
import { loadIncidents } from "../_lib/incidents";

export const metadata = { title: "Incidents" };

const KIND: Record<string, { tone: Tone; en: string }> = {
  lateness: { tone: "warnSoft", en: "LATENESS" },
  conduct: { tone: "brandSoft", en: "CONDUCT" },
  safety: { tone: "neutral", en: "SAFETY" },
};

/** P5 · Incident notes (desktop: form + recent; phone: recent + "new"). */
export default async function IncidentsPage(props: PageProps<"/pic/incidents">) {
  const sp = await props.searchParams;
  const booking = typeof sp.booking === "string" ? sp.booking : undefined;
  const { t, lang } = await getT("th");
  const { options, recent } = await loadIncidents(lang);
  return (
    <Page>
      <PageHeader
        title="INCIDENTS"
        right={
          <Link href="/pic/incidents/new" className="inline-flex h-11 items-center bg-ink px-4 text-[14px] font-bold text-white lg:hidden">
            + {t("บันทึก", "New")}
          </Link>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[560px_minmax(0,1fr)] lg:items-start">
        <div className="hidden flex-col gap-4 border-2 border-ink bg-white p-[22px] lg:flex">
          <Display size={48}>NEW INCIDENT</Display>
          <IncidentForm options={options} initial={booking} />
        </div>
        <div className="border border-line bg-white">
          <div className="display border-b border-line px-[18px] py-3.5 text-[24px]">{t("ล่าสุดในร้านของคุณ", "RECENT AT YOUR VENUES")}</div>
          {recent.length === 0 && (
            <div className="p-4">
              <Empty title={t("ยังไม่มีบันทึก", "No incidents yet")} />
            </div>
          )}
          {recent.map((i) => {
            const k = KIND[i.kind] ?? KIND.safety;
            return (
              <div
                key={i.id}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 border-b border-hair px-[18px] py-3 text-[13px] last:border-b-0 lg:grid-cols-[110px_120px_minmax(0,1fr)_130px] lg:items-center lg:gap-3.5"
              >
                <Badge tone={k.tone} className="justify-self-start">
                  {k.en}
                </Badge>
                <b className="lg:order-none">{i.nickname}</b>
                <span className="col-span-2 text-muted lg:col-span-1">{i.note}</span>
                <span className="col-span-2 font-mono text-[11px] font-medium text-muted lg:col-span-1 lg:text-right">
                  {i.night ? fmtNight(i.night, lang, { dow: false }) : ""}
                  {i.venue ? ` · ${i.venue}` : ""}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </Page>
  );
}
