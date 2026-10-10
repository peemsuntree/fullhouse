import Link from "next/link";
import { sql } from "drizzle-orm";
import { Page } from "@/components/shell/app-shell";
import { AddVenueButton, StageSelect } from "@/components/admin/venues/venue-forms";
import { BILLING, DOW, STAGE_TOP, STAGES } from "@/components/admin/venues/fields";
import { withAuth } from "@/server/auth";
import { bkkToday, fmtNight } from "@/lib/time";
import { baht } from "@/lib/money";
import { cn } from "@/lib/cn";

export const metadata = { title: "Venues" };

type V = {
  id: string;
  name: string;
  stage: string;
  area: string | null;
  type: string | null;
  capacity: number | null;
  open_nights: number[];
  pic: string | null;
  weekly_budget: string | null;
  billing_mode: string;
  terms_days: number;
  next_action: string | null;
  next_action_date: string | null;
  invoice_ready: boolean;
  users: number;
  main_contact: string | null;
};

export default async function VenuesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const stageF = sp.stage ?? "";
  const today = bkkToday();
  const venues = await withAuth((tx) =>
    tx.execute<V>(sql`
      select v.id, v.name, v.stage::text as stage, v.area, v.type, v.capacity, v.open_nights, u.name as pic, v.weekly_budget,
        v.billing_mode::text as billing_mode, v.terms_days, v.next_action, v.next_action_date::text as next_action_date,
        (coalesce(v.legal_name, v.legal_name_th) is not null and v.tax_id is not null and v.address is not null and v.branch is not null) as invoice_ready,
        (select count(*)::int from users x where x.venue_id = v.id and x.role = 'venue' and x.deleted_at is null and x.status <> 'disabled') as users,
        (select c.name from venue_contacts c where c.venue_id = v.id and c.is_main and c.deleted_at is null limit 1) as main_contact
      from venues v left join users u on u.id = v.pic_user_id
      where v.deleted_at is null
      order by array_position(array['active','trial','negotiation','proposal','meeting','contacted','lead','paused','lost'], v.stage::text), v.name`),
  );
  const shown = venues.filter((v) => !stageF || v.stage === stageF);

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="display text-[44px] leading-none lg:text-[56px]">
          VENUES <span className="text-faint">{venues.length}</span>
        </h1>
        <AddVenueButton />
      </div>

      {/* pipeline */}
      <div className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
        <div className="grid min-w-[1000px] grid-cols-9 gap-1.5">
          {STAGES.map((s) => {
            const list = venues.filter((v) => v.stage === s.value);
            return (
              <div key={s.value} className="flex min-h-[180px] flex-col border border-line bg-white" style={{ borderTop: `3px solid ${STAGE_TOP[s.value]}` }}>
                <Link
                  href={stageF === s.value ? "/admin/venues" : `/admin/venues?stage=${s.value}`}
                  className={cn("flex justify-between px-2.5 py-2 font-mono text-[10.5px] font-semibold", stageF === s.value && "bg-ink text-white")}
                >
                  <span>{s.label.toUpperCase()}</span>
                  <span className={stageF === s.value ? "text-white" : "text-muted"}>{list.length}</span>
                </Link>
                {list.map((v) => (
                  <Link key={v.id} href={`/admin/venues/${v.id}`} className="mx-1.5 mb-1.5 flex flex-col gap-0.5 bg-paper p-2 hover:bg-brand hover:text-white">
                    <span className="display text-[15px] leading-[1.1]">{v.name}</span>
                    <span className="text-[11px] opacity-80">{v.next_action ? `${v.next_action}${v.next_action_date ? ` · ${fmtNight(v.next_action_date, "en", { dow: false })}` : ""}` : (v.area ?? "—")}</span>
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* table */}
      <div className="overflow-x-auto border border-line bg-white">
        <div className="min-w-[1080px]">
          <div className="grid gap-3 border-b border-line px-4 py-2.5 font-mono text-[10.5px] font-medium text-muted" style={{ gridTemplateColumns: COLS }}>
            <span>VENUE</span>
            <span>STAGE</span>
            <span>PIC</span>
            <span>OPEN NIGHTS</span>
            <span>BUDGET / WEEK</span>
            <span>TERMS</span>
            <span>INVOICING</span>
            <span>USERS</span>
            <span>NEXT ACTION</span>
          </div>
          {shown.map((v) => {
            const overdue = v.next_action_date && v.next_action_date < today;
            return (
              <div key={v.id} className="grid items-center gap-3 border-b border-hair px-4 py-2.5 text-[13px] last:border-b-0" style={{ gridTemplateColumns: COLS }}>
                <Link href={`/admin/venues/${v.id}`} className="min-w-0 hover:text-brand">
                  <div className="display truncate text-[18px] leading-tight">{v.name}</div>
                  <div className="truncate font-mono text-[11px] text-muted">
                    {[v.type, v.area, v.capacity ? `cap ${v.capacity}` : null].filter(Boolean).join(" · ") || "—"}
                  </div>
                </Link>
                <StageSelect venueId={v.id} stage={v.stage} compact />
                <span>{v.pic ?? "—"}</span>
                <span className="font-mono text-[12px]">{v.open_nights?.length ? v.open_nights.map((d) => DOW[d]).join(" ") : "—"}</span>
                <span className="font-mono text-[12px]">{v.weekly_budget ? baht(v.weekly_budget) : "—"}</span>
                <span className="text-[12px]">
                  {BILLING.find((b) => b.value === v.billing_mode)?.label} · {v.terms_days}d
                </span>
                <span className={cn("font-mono text-[11px] font-semibold", v.invoice_ready ? "text-ok-ink" : "text-brand")}>{v.invoice_ready ? "✓ READY" : "DETAILS MISSING"}</span>
                <span className="font-mono text-[12px]">{v.users}</span>
                <span className={cn("truncate text-[12px]", overdue && "font-semibold text-brand")}>
                  {v.next_action ? `${v.next_action}${v.next_action_date ? ` · ${fmtNight(v.next_action_date, "en", { dow: false })}` : ""}` : "—"}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </Page>
  );
}

const COLS = "minmax(170px,1.3fr) 130px 70px 120px 100px 150px 120px 50px minmax(160px,1.2fr)";
