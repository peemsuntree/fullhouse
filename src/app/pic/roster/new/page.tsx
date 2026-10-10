import Link from "next/link";
import { asc, isNull, and, sql } from "drizzle-orm";
import { people } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { Display } from "@/components/ui";
import { AddPersonForm } from "@/components/pic/add-person-form";
import { getT } from "@/lib/i18n/server";
import { withAuth } from "@/server/auth";

export const metadata = { title: "Add person" };

/** P8 · Add person (phone; desktop uses the roster side panel). */
export default async function AddPersonPage() {
  const { t } = await getT("th");
  const types = await withAuth((tx) =>
    tx
      .selectDistinct({ type: people.type })
      .from(people)
      .where(and(isNull(people.deletedAt), sql`${people.type} is not null`))
      .orderBy(asc(people.type)),
  );
  return (
    <Page className="max-w-[600px]">
      <Link href="/pic/roster" className="label">
        ✕ {t("ปิด", "CLOSE")}
      </Link>
      <Display as="h1" size={44}>
        ADD PERSON
      </Display>
      <AddPersonForm openHrefBase="/pic/roster/__ID__" closeHref="/pic/roster" types={types.map((x) => x.type!).filter(Boolean)} phone />
    </Page>
  );
}
