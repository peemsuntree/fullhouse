import { redirect } from "next/navigation";
import { Page } from "@/components/shell/app-shell";
import { Label } from "@/components/ui";
import { CashNote, KpiRow, MarginBars, NeedsList, TonightTable, VatCard } from "@/components/admin/dashboard/dashboard";
import { requireUser } from "@/server/auth";
import { dashboardData } from "@/server/queries/founder";
import { fmtNight } from "@/lib/time";

/** F1 · Founder dashboard — tonight across venues, money at a glance, what needs a founder. */
export default async function DashboardPage() {
  const u = await requireUser({ roles: ["founder", "accountant"] });
  if (u.role === "accountant") redirect("/admin/money/exports");
  const d = await dashboardData();
  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Label size={12}>
            {fmtNight(d.today, "en", { year: true }).toUpperCase()} · {d.nowLabel} BANGKOK
          </Label>
          <h1 className="display text-[44px] leading-none lg:text-[56px]">TONIGHT</h1>
        </div>
        <span className="flex h-10 items-center border border-edge bg-white px-3.5 text-[13px] font-semibold">
          Week {fmtNight(d.week.start, "en", { dow: false })} – {fmtNight(d.week.end, "en", { dow: false })}
        </span>
      </div>
      <KpiRow d={d} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <TonightTable d={d} />
          <CashNote d={d} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <MarginBars d={d} />
          <NeedsList needs={d.needs} />
          <VatCard d={d} />
        </div>
      </div>
    </Page>
  );
}
