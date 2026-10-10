import "server-only";
import { sql } from "drizzle-orm";
import { withAuth } from "@/server/auth";

/** Counts for the founder sidebar badges. */
export async function adminBadges() {
  return withAuth(async (tx) => {
    const [r] = await tx.execute<{
      applications: number;
      disputes: number;
      drafts: number;
      payrun: number;
      overdue: number;
      to_issue: number;
      venues: number;
    }>(sql`select
      (select count(*)::int from join_applications where status in ('pending','held')) as applications,
      (select count(*)::int from bookings where status = 'disputed') as disputes,
      (select count(*)::int from shortlists s join venue_nights n on n.id = s.venue_night_id where s.status = 'draft' and n.night >= current_date) as drafts,
      (select count(*)::int from payouts where status in ('due','blocked')) as payrun,
      (select count(*)::int from invoices where status in ('issued','part_paid') and due_date < current_date) as overdue,
      (select count(*)::int from invoices where status = 'draft') as to_issue,
      (select count(*)::int from venues where deleted_at is null) as venues`);
    return r;
  });
}
