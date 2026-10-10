import { withAuth } from "@/server/auth";
import { founderInbox } from "@/server/queries/inbox";
import { Screen } from "@/components/admin/mobile/ui";
import { InboxList } from "@/components/admin/mobile/inbox-list";
import { PageHeader } from "@/components/shell/page-header";

export const metadata = { title: "Inbox" };

/** M2 · Inbox — everything waiting on a founder. */
export default async function InboxPage() {
  const items = await withAuth((tx) => founderInbox(tx));
  return (
    <Screen>
      <PageHeader title="Inbox" count={items.length > 0 ? items.length : undefined} />
      <InboxList items={items} />
    </Screen>
  );
}
