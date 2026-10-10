import type { Metadata } from "next";
import { Page } from "@/components/shell/app-shell";
import { PayRun, RunTickButton } from "@/components/money/payrun";
import { requireUser, withAuth } from "@/server/auth";
import { payRunData } from "@/server/domain/payouts";
import { bkkToday } from "@/lib/time";
import { payRunKicker } from "@/components/money/kicker";

export const metadata: Metadata = { title: "Pay run" };

/** F10 — one payout per KOL per night, released when the night locks. */
export default async function PayRunPage() {
  const u = await requireUser({ roles: ["founder"] });
  const { rows, kicker } = await withAuth(async (tx) => {
    const rows = await payRunData(tx, u);
    return { rows, kicker: await payRunKicker(tx, rows) };
  });
  return (
    <Page>
      <PayRun rows={rows} kicker={kicker} today={bkkToday()} />
      <RunTickButton />
    </Page>
  );
}
