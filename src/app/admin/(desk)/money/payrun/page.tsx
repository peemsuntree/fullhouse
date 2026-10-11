import type { Metadata } from "next";
import { Page } from "@/components/shell/app-shell";
import { PayRun, RunTickButton } from "@/components/money/payrun";
import { requireUser, withAuth } from "@/server/auth";
import { payRunData } from "@/server/domain/payouts";
import { bkkToday } from "@/lib/time";

export const metadata: Metadata = { title: "Pay run" };

/** F10 — one payout per KOL per night, released when the night locks. */
export default async function PayRunPage() {
  const u = await requireUser({ roles: ["founder"] });
  const rows = await withAuth((tx) => payRunData(tx, u));
  return (
    <Page>
      <PayRun rows={rows} today={bkkToday()} />
      <RunTickButton />
    </Page>
  );
}
