import { Page } from "@/components/shell/app-shell";
import { ShortlistBuilder } from "@/components/builder/shortlist-builder";

export const metadata = { title: "Shortlist builder" };

/** F5 — founders build and publish a venue night's shortlist. */
export default async function ShortlistBuilderPage({ params }: { params: Promise<{ venueNightId: string }> }) {
  const { venueNightId } = await params;
  return (
    <Page>
      <ShortlistBuilder venueNightId={venueNightId} basePath="/admin/shortlists" />
    </Page>
  );
}
