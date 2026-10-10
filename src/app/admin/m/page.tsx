import Link from "next/link";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { bookings, settings, users, venueNights, venues } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { founderInbox, inboxSummary } from "@/server/queries/inbox";
import { Empty, Label, Segments, SEG } from "@/components/ui";
import { RoleBox, Screen, TopRow } from "@/components/admin/mobile/ui";
import { PageHeader } from "@/components/shell/page-header";
import { add, baht, bahtShort, num, sub } from "@/lib/money";
import { addDays, businessNight, fmtNight, monthLabel, monthOf } from "@/lib/time";
import { cn } from "@/lib/cn";

export const metadata = { title: "Today" };

/** M1 · Today — all venues tonight. */
export default async function TodayPage() {
  const data = await withAuth(async (tx, u) => {
    const [s] = await tx
      .select({ cutoff: settings.nightCutoffHour, lockHour: settings.nightLockHour, vatThreshold: settings.vatThreshold })
      .from(settings)
      .where(eq(settings.id, 1));
    const now = new Date();
    const tonight = businessNight(now, s?.cutoff ?? 6);
    const inbox = await founderInbox(tx, { now });

    const rows = await tx
      .select({
        venueId: bookings.venueId,
        status: bookings.status,
        pax: bookings.pax,
        venuePrice: bookings.venuePrice,
        netPay: bookings.netPay,
      })
      .from(bookings)
      .where(and(eq(bookings.night, tonight), inArray(bookings.status, ["requested", "confirmed", "attended", "disputed", "no_show", "no_entry"])))
      .orderBy(asc(bookings.createdAt));
    const open = await tx
      .select({ venueId: venueNights.venueId, openSlots: venueNights.openSlots })
      .from(venueNights)
      .where(and(eq(venueNights.night, tonight), eq(venueNights.closed, false), gt(venueNights.openSlots, 0)));
    const venueIds = [...new Set([...rows.map((r) => r.venueId), ...open.map((o) => o.venueId)])];
    const vs = venueIds.length
      ? await tx
          .select({ id: venues.id, name: venues.name, picName: users.name })
          .from(venues)
          .leftJoin(users, eq(users.id, venues.picUserId))
          .where(inArray(venues.id, venueIds))
          .orderBy(asc(venues.name))
      : [];

    const month = monthOf(tonight);
    const yearStart = `${tonight.slice(0, 4)}-01-01`;
    const tomorrow = addDays(tonight, 1);
    const [m] = await tx.execute<{
      cash_in: string;
      paid_out: string;
      expenses: string;
      due_count: number;
      due_net: string;
      overdue: string;
      gross_year: string;
    }>(sql`select
      (select coalesce(sum(amount), 0) from receipts where voided_at is null and date between ${month.start} and ${month.end}) as cash_in,
      (select coalesce(sum(amount), 0) from payments where paid_at between ${month.start} and ${month.end}) as paid_out,
      (select coalesce(sum(amount), 0) from expenses where deleted_at is null and date_paid between ${month.start} and ${month.end}) as expenses,
      (select count(*)::int from payouts where status in ('pending','due') and pay_by <= ${tomorrow}) as due_count,
      (select coalesce(sum(net), 0) from payouts where status in ('pending','due') and pay_by <= ${tomorrow}) as due_net,
      (select coalesce(sum(i.net_expected - coalesce((select sum(r.amount) from receipts r where r.invoice_id = i.id and r.voided_at is null), 0)), 0)
         from invoices i where i.status in ('issued','part_paid') and i.due_date < ${tonight}) as overdue,
      (select coalesce(sum(amount + wht_deducted), 0) from receipts where voided_at is null and date >= ${yearStart}) as gross_year`);

    return { u, s, tonight, inbox, rows, open, vs, m };
  });

  const { u, s, tonight, inbox, rows, open, vs, m } = data;
  const counted = rows.filter((r) => r.status !== "requested");
  const arrived = rows.filter((r) => r.status === "attended").length;
  const marginRows = rows.filter((r) => r.status === "attended" || r.status === "confirmed");
  const margin = add(...marginRows.map((r) => sub(r.venuePrice, r.netPay)));
  const cash = sub(sub(m.cash_in, m.paid_out), m.expenses);
  const vatPct = num(s?.vatThreshold) ? Math.round((num(m.gross_year) / num(s?.vatThreshold)) * 100) : 0;
  const lockHour = String(s?.lockHour ?? 4).padStart(2, "0");

  const venueRows = vs.map((v) => {
    const b = rows.filter((r) => r.venueId === v.id);
    const slots = open.find((o) => o.venueId === v.id)?.openSlots ?? 0;
    const used = b.filter((r) => ["requested", "confirmed", "attended", "disputed"].includes(r.status)).reduce((n, r) => n + r.pax, 0);
    const unfilled = Math.max(0, slots - used);
    const order = { attended: 0, disputed: 1, no_show: 2, no_entry: 2, confirmed: 3, requested: 3 } as Record<string, number>;
    const colors = [...b]
      .sort((a, c) => order[a.status] - order[c.status])
      .map((r) =>
        r.status === "attended" ? SEG.ok : r.status === "disputed" ? SEG.warn : r.status === "no_show" || r.status === "no_entry" ? SEG.brand : "#CFC7C1",
      )
      .concat(Array.from({ length: unfilled }, () => "#EFEAE6"));
    const disputed = b.filter((r) => r.status === "disputed").length;
    const noShow = b.filter((r) => r.status === "no_show" || r.status === "no_entry").length;
    const flag = disputed
      ? { text: `${disputed} disputed`, cls: "text-warn-ink" }
      : noShow
        ? { text: `${noShow} no-show`, cls: "text-brand" }
        : unfilled
          ? { text: `${unfilled} slot${unfilled === 1 ? "" : "s"} unfilled`, cls: "text-muted" }
          : null;
    const billed = add(...b.filter((r) => ["attended", "confirmed", "disputed"].includes(r.status)).map((r) => r.venuePrice));
    return {
      ...v,
      arrived: b.filter((r) => r.status === "attended").length,
      booked: b.filter((r) => r.status !== "requested").length,
      colors,
      flag,
      billed,
    };
  });

  return (
    <Screen>
      <TopRow alsoPic={u.alsoPic} className="lg:hidden" />

      <PageHeader
        kicker={
          <>
            {fmtNight(tonight).toUpperCase()} · LOCKS {lockHour}:00
          </>
        }
        title="Tonight"
        right={
          <div className="hidden lg:block">
            <RoleBox alsoPic={u.alsoPic} />
          </div>
        }
      />

      <div className="grid grid-cols-3 bg-brand text-white">
        {[
          { l: "ARRIVED", v: `${arrived}/${counted.length}` },
          { l: "MARGIN", v: bahtShort(margin) },
          { l: "VENUES", v: String(vs.length) },
        ].map((x, i) => (
          <div key={x.l} className={cn("min-w-0 px-2.5 py-3", i > 0 && "border-l border-white/25")}>
            <div className="font-mono text-[10px] font-medium text-white/80">{x.l}</div>
            <div className="display mt-1 whitespace-nowrap text-[30px]">{x.v}</div>
          </div>
        ))}
      </div>

      <Link href="/admin/m/inbox" className="flex items-center justify-between gap-3 border-2 border-ink bg-white px-4 py-3.5">
        <div className="min-w-0">
          <div className="display text-[22px]">{inbox.length ? `${inbox.length} need you` : "Nothing waiting"}</div>
          <div className="mt-0.5 text-[12px] leading-snug text-muted">{inbox.length ? inboxSummary(inbox) : "Inbox is clear"}</div>
        </div>
        <span className="display text-[28px] text-brand">→</span>
      </Link>

      {venueRows.length ? (
        <div className="border border-line bg-white">
          {venueRows.map((v) => (
            <div key={v.id} className="border-b border-hair px-3.5 py-3 last:border-b-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="display truncate text-[20px]">{v.name}</span>
                <span className="font-mono text-[13px] font-semibold">
                  {v.arrived}/{v.booked}
                </span>
              </div>
              {v.colors.length > 0 && <Segments colors={v.colors} height={5} gap={2} className="mt-2" />}
              <div className="mt-2 flex items-center justify-between gap-3 font-mono text-[11px] font-medium">
                <span className="truncate text-muted">
                  PIC {v.picName ?? "—"} · {baht(v.billed)}
                </span>
                {v.flag && <span className={cn("shrink-0 font-semibold", v.flag.cls)}>{v.flag.text}</span>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty title="No venues open tonight" />
      )}

      <div className="grid grid-cols-2 gap-px border border-line bg-line">
        <Link href="/admin/money/pnl" className="bg-white p-3">
          <Label size={10}>Cash · {monthLabel(Number(tonight.slice(5, 7))).toUpperCase()}</Label>
          <div className="display mt-1 truncate text-[26px]">{baht(cash)}</div>
          <div className="mt-0.5 text-[11px] text-muted">in {bahtShort(m.cash_in)} · out {bahtShort(add(m.paid_out, m.expenses))}</div>
        </Link>
        <Link href="/admin/m/payrun" className="bg-white p-3">
          <Label size={10}>Payouts due AM</Label>
          <div className="display mt-1 truncate text-[26px]">
            {m.due_count} · {baht(m.due_net)}
          </div>
          <div className="mt-0.5 text-[11px] text-muted">by {fmtNight(addDays(tonight, 1))}</div>
        </Link>
        <Link href="/admin/money/billing?tab=payments" className="bg-white p-3">
          <Label size={10}>Overdue</Label>
          <div className={cn("display mt-1 truncate text-[26px]", num(m.overdue) > 0 && "text-brand")}>{baht(m.overdue)}</div>
        </Link>
        <Link href="/admin/money/tax" className="bg-white p-3">
          <Label size={10}>VAT threshold</Label>
          <div className={cn("display mt-1 truncate text-[26px]", vatPct >= 80 && "text-warn-ink")}>{vatPct}%</div>
          <div className="mt-0.5 text-[11px] text-muted">
            {bahtShort(m.gross_year)} of {bahtShort(s?.vatThreshold)}
          </div>
        </Link>
      </div>
    </Screen>
  );
}
