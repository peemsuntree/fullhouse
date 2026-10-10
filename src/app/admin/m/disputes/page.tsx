import Link from "next/link";
import { withAuth } from "@/server/auth";
import { founderInbox, type InboxDispute } from "@/server/queries/inbox";
import { Empty } from "@/components/ui";
import { BackLink, Screen } from "@/components/admin/mobile/ui";
import { markLabel } from "@/components/admin/mobile/format";
import { baht } from "@/lib/money";
import { fmtNight } from "@/lib/time";

export const metadata = { title: "Disputes" };

/** M3 list — every disputed booking waiting on a founder. */
export default async function DisputesPage() {
  const items = await withAuth((tx) => founderInbox(tx));
  const disputes = items.filter((i): i is InboxDispute => i.kind === "dispute");
  return (
    <Screen>
      <BackLink href="/admin/m/inbox">INBOX</BackLink>
      <h1 className="display text-[44px]">
        Disputes {disputes.length > 0 && <span className="text-brand">{disputes.length}</span>}
      </h1>
      {disputes.length === 0 ? (
        <Empty title="No disputes">PIC and venue agree on every booking.</Empty>
      ) : (
        <div className="border border-line bg-white">
          {disputes.map((d) => (
            <Link key={d.bookingId} href={`/admin/m/disputes/${d.bookingId}`} className="flex items-center justify-between gap-3 border-b border-hair px-3.5 py-3 last:border-b-0">
              <div className="min-w-0">
                <div className="display truncate text-[20px]">
                  {d.nickname} <span className="text-muted">@ {d.venueName}</span>
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-muted">
                  {fmtNight(d.night)} · PIC {markLabel(d.picMark)} · venue {markLabel(d.venueMark)} · {baht(d.venuePrice)}
                </div>
              </div>
              <span className="display text-[22px] text-brand">→</span>
            </Link>
          ))}
        </div>
      )}
    </Screen>
  );
}
