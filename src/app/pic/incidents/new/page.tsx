import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { Display } from "@/components/ui";
import { IncidentForm } from "@/components/pic/incident-form";
import { getT } from "@/lib/i18n/server";
import { loadIncidents } from "../../_lib/incidents";

export const metadata = { title: "New incident" };

/** P5 · Incident note (phone). */
export default async function NewIncidentPage(props: PageProps<"/pic/incidents/new">) {
  const sp = await props.searchParams;
  const booking = typeof sp.booking === "string" ? sp.booking : undefined;
  const { t, lang } = await getT("th");
  const { options } = await loadIncidents(lang);
  return (
    <Page className="max-w-[600px]">
      <Link href="/pic/incidents" className="label">
        ✕ {t("ปิด", "CLOSE")}
      </Link>
      <Display as="h1" size={44}>
        INCIDENT
      </Display>
      <IncidentForm options={options} initial={booking} afterSave="/pic/incidents" phone />
    </Page>
  );
}
