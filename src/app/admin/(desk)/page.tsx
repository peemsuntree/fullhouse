import { redirect } from "next/navigation";
import { Page } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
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
      <PageHeader
        kicker={
          <>
            {fmtNight(d.today, "en", { year: true }).toUpperCase()} · {d.nowLabel} BANGKOK
          </>
        }
        title="TONIGHT"
        right={
          <span className="flex h-10 items-center border border-edge bg-white px-3.5 text-[13px] font-semibold">
            Week {fmtNight(d.week.start, "en", { dow: false })} – {fmtNight(d.week.end, "en", { dow: false })}
          </span>
        }
      />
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
