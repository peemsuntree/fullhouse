import { Page } from "@/components/shell/app-shell";
import { ShortlistBuilder } from "@/components/builder/shortlist-builder";

export const metadata = { title: "Shortlist builder" };

/** F5 builder mounted in the PIC app (shared component from the builder build). */
export default async function PicShortlistBuilder(props: PageProps<"/pic/shortlists/[venueNightId]">) {
  const { venueNightId } = await props.params;
  return (
    <Page>
      <ShortlistBuilder venueNightId={venueNightId} basePath="/pic/shortlists" />
    </Page>
  );
}
