import type { Metadata } from "next";
import { PayRun } from "@/components/money/payrun";
import { requireUser, withAuth } from "@/server/auth";
import { payRunData } from "@/server/domain/payouts";
import { bkkToday } from "@/lib/time";

export const metadata: Metadata = { title: "Pay run" };

/** M5 — the pay run on the founder's phone: tick the ready payouts, mark paid with ref + slip. */
export default async function MobilePayRun() {
  const u = await requireUser({ roles: ["founder"] });
  const rows = await withAuth((tx) => payRunData(tx, u, { paidDays: 1 }));
  return (
    <div className="mx-auto flex w-full max-w-[480px] flex-col gap-3 px-4 pb-6 pt-3">
      <PayRun
        rows={rows}
        kicker={
          <>
            <a href="/admin/m/more">← MONEY</a>
          </>
        }
        today={bkkToday()}
        compact
      />
      <a href="/admin/money/payrun" className="text-center font-mono text-[11px] font-semibold text-muted">
        DESKTOP PAY RUN →
      </a>
    </div>
  );
}
