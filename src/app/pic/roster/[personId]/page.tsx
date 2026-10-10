import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, isNull, and, sql } from "drizzle-orm";
import { people } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { PersonEditor } from "@/components/pic/person-editor";
import { getT } from "@/lib/i18n/server";
import { withAuth } from "@/server/auth";
import { loadPerson } from "../../_lib/roster";

export const metadata = { title: "Person" };

/** P8 · Edit person (phone page; desktop edits inline in the roster panel). */
export default async function PersonPage(props: PageProps<"/pic/roster/[personId]">) {
  const { personId } = await props.params;
  const { t } = await getT("th");
  const { data, types } = await withAuth(async (tx) => ({
    data: await loadPerson(tx, personId),
    types: await tx
      .selectDistinct({ type: people.type })
      .from(people)
      .where(and(isNull(people.deletedAt), sql`${people.type} is not null`))
      .orderBy(asc(people.type)),
  }));
  if (!data) notFound();
  return (
    <Page className="max-w-[600px]">
      <Link href="/pic/roster" className="label">
        ← ROSTER
      </Link>
      <PersonEditor data={data} closeHref="/pic/roster" types={types.map((x) => x.type!).filter(Boolean)} />
      <Link href={`/pic/roster?sel=${data.person.id}`} className="hidden font-mono text-[11px] font-semibold text-brand lg:block">
        {t("เปิดในตาราง →", "OPEN IN THE TABLE →")}
      </Link>
    </Page>
  );
}
