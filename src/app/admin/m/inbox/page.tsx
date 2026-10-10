import { withAuth } from "@/server/auth";
import { founderInbox } from "@/server/queries/inbox";
import { Screen } from "@/components/admin/mobile/ui";
import { InboxList } from "@/components/admin/mobile/inbox-list";

export const metadata = { title: "Inbox" };

/** M2 · Inbox — everything waiting on a founder. */
export default async function InboxPage() {
  const items = await withAuth((tx) => founderInbox(tx));
  return (
    <Screen>
      <div className="mt-1">
        <div className="label">Waiting on a founder</div>
        <h1 className="display mt-0.5 text-[48px]">
          Inbox {items.length > 0 && <span className="text-brand">{items.length}</span>}
        </h1>
      </div>
      <InboxList items={items} />
    </Screen>
  );
}
