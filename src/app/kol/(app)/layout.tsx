import { and, eq, gte } from "drizzle-orm";
import { bookings } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { businessNight } from "@/lib/time";
import { KolTabBar } from "@/components/kol/tab-bar";

/** Active KOLs only (pending applicants are sent to /kol/apply). Bottom tabs: HOME · JOBS · PAY · ME. */
export default async function KolAppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser({ roles: ["kol"] });
  const offers = u.personId
    ? await withAuth((tx) =>
        tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(and(eq(bookings.personId, u.personId!), eq(bookings.status, "requested"), gte(bookings.night, businessNight()))),
      )
    : [];
  return (
    <>
      <div className="pb-24">{children}</div>
      <KolTabBar badges={{ home: offers.length }} />
    </>
  );
}
