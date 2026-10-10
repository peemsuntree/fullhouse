import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq, inArray, isNull, and, gte } from "drizzle-orm";
import { holidays, invites, settings, tiers, users } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { HolidayAdd, HolidayChip, InviteStaff, SettingsForm, StaffMenu } from "@/components/money/settings-forms";
import { requireUser, withAuth } from "@/server/auth";
import { companyMissing } from "@/lib/tax";
import { baht } from "@/lib/money";
import { bkkToday, fmtNight } from "@/lib/time";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Settings" };

const TABS = [
  ["company", "Company + tax"],
  ["tiers", "Tiers"],
  ["holidays", "Holidays"],
  ["users", "Users and roles"],
  ["audit", "Audit log"],
] as const;

/** F14 — settings and Full House users. */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireUser({ roles: ["founder"] });
  const { tab: t } = await searchParams;
  const tab = TABS.some(([k]) => k === t) ? t! : "company";
  const year = Number(bkkToday().slice(0, 4));
  const d = await withAuth(async (tx) => {
    const [s] = await tx.select().from(settings).where(eq(settings.id, 1));
    const hol = await tx.select().from(holidays).where(gte(holidays.date, `${year - 1}-01-01`)).orderBy(asc(holidays.date));
    const staff = await tx
      .select({ id: users.id, name: users.name, email: users.email, role: users.role, alsoPic: users.alsoPic, status: users.status, last: users.lastSignInAt })
      .from(users)
      .where(and(inArray(users.role, ["founder", "pic", "accountant"]), isNull(users.deletedAt)))
      .orderBy(asc(users.role), asc(users.name));
    const pending = await tx
      .select({ email: invites.email, role: invites.role, expiresAt: invites.expiresAt })
      .from(invites)
      .where(and(inArray(invites.role, ["founder", "pic", "accountant"]), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
    const tierRows = tab === "tiers" ? await tx.select().from(tiers).orderBy(asc(tiers.offer), asc(tiers.feeTier)) : [];
    return { s, hol, staff, pending: pending.filter((p) => p.expiresAt > new Date()), tierRows };
  });
  const s = d.s;
  const users_ = (
    <div className="flex flex-col border border-line bg-white">
      <div className="flex items-baseline justify-between px-4 pb-2 pt-4">
        <span className="display text-[22px]">FULL HOUSE USERS</span>
        <InviteStaff />
      </div>
      {d.staff.map((u) => (
        <div key={u.id} className="flex items-center justify-between gap-2 border-t border-hair px-4 py-2.5 text-[13px]">
          <div className="flex min-w-0 flex-col">
            <b className={u.status === "disabled" ? "text-faint line-through" : undefined}>{u.name}</b>
            <span className="truncate font-mono text-[11px] font-medium text-muted">{u.email}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="flex gap-1">
              {(u.role === "accountant" ? ["VIEW CSV"] : u.role === "founder" ? (u.alsoPic ? ["FOUNDER", "PIC"] : ["FOUNDER"]) : ["PIC"]).map((r) => (
                <span key={r} className="bg-ink px-[7px] py-[3px] font-mono text-[10.5px] font-semibold text-white">
                  {r}
                </span>
              ))}
              {u.status !== "active" && <span className="bg-chip px-[7px] py-[3px] font-mono text-[10.5px] font-semibold text-muted">{u.status.toUpperCase()}</span>}
            </div>
            <StaffMenu id={u.id} role={u.role} alsoPic={u.alsoPic} status={u.status} self={u.id === me.id} />
          </div>
        </div>
      ))}
      {d.pending.map((p) => (
        <div key={p.email} className="flex items-center justify-between border-t border-hair px-4 py-2.5 text-[13px] text-muted">
          <span className="font-mono text-[11px]">{p.email}</span>
          <span className="font-mono text-[10.5px] font-semibold">INVITED · {p.role.toUpperCase()}</span>
        </div>
      ))}
      <Link href="/admin/audit" className="flex justify-between border-t border-line px-4 py-3.5 text-[13px]">
        <span>Audit log · every change, sign-in and ID/bank view</span>
        <span className="font-mono text-[12px] font-semibold text-brand">OPEN →</span>
      </Link>
    </div>
  );
  const thisYear = d.hol.filter((h) => h.date.startsWith(String(year)) || h.date >= `${year}-01-01`);
  const holidaysBlock = (
    <div className="flex flex-col gap-2 border border-line bg-white p-4">
      <span className="display text-[18px]">HOLIDAYS {year}</span>
      <div className="flex flex-wrap gap-1">
        {thisYear.map((h) => (
          <HolidayChip key={h.date} date={h.date} name={h.name} label={fmtNight(h.date, "en", { dow: false }).toUpperCase()} />
        ))}
      </div>
      <HolidayAdd />
      <span className="text-[12px] text-muted">Payouts falling due on a holiday move to the next working day.</span>
    </div>
  );
  return (
    <Page>
      <div className="display text-[56px] leading-none">SETTINGS</div>
      <div className="flex flex-wrap border-b-2 border-ink">
        {TABS.map(([k, l]) => (
          <Link key={k} href={k === "audit" ? "/admin/audit" : `/admin/settings?tab=${k}`} className={cn("px-4 py-2.5 text-[14px] font-semibold", k === tab ? "bg-ink text-white" : "")}>
            {l}
          </Link>
        ))}
      </div>
      {tab === "company" && s && (
        <div className="grid items-start gap-5 xl:grid-cols-3">
          <div className="xl:col-span-2">
        <SettingsForm
          missing={companyMissing(s)}
          v={{
            companyNameTh: s.companyNameTh ?? "",
            companyNameEn: s.companyNameEn ?? "",
            taxId: s.taxId ?? "",
            branch: s.branch,
            addressTh: s.addressTh ?? "",
            addressEn: s.addressEn ?? "",
            bankForVenues: s.bankForVenues ?? "",
            vatRegistered: s.vatRegistered,
            whtRatePct: String(Number(s.whtRate) * 100),
            whtThreshold: String(Number(s.whtThreshold)),
            incomeLine: s.incomeLine,
            payDayOffset: s.payDayOffset,
            nightCutoffHour: s.nightCutoffHour,
            nightLockHour: s.nightLockHour,
            lockAfterCheckoutMinutes: s.lockAfterCheckoutMinutes,
            lateMinutes: s.lateMinutes,
            defaultTermsDays: s.defaultTermsDays,
            lowMarginPct: String(Number(s.lowMarginPct)),
            kolNoticeVersion: s.kolNoticeVersion,
            supportPhone: s.supportPhone ?? "",
          }}
        />
          </div>
          <div className="flex flex-col gap-5 xl:pt-[66px]">
            {users_}
            {holidaysBlock}
          </div>
        </div>
      )}
      {tab === "holidays" && <div className="max-w-[560px]">{holidaysBlock}</div>}
      {tab === "users" && <div className="max-w-[560px]">{users_}</div>}
      {tab === "tiers" && (
        <div className="flex max-w-[720px] flex-col gap-3">
          <div className="border border-line bg-white">
            <div className="grid grid-cols-[1fr_1fr_110px_110px] gap-2 border-b border-line px-4 py-2.5 label" style={{ fontSize: 10.5 }}>
              <span>OFFER</span>
              <span>FEE TIER</span>
              <span className="text-right">VENUE PRICE</span>
              <span className="text-right">NET PAY</span>
            </div>
            {d.tierRows.map((r) => (
              <div key={r.id} className="grid grid-cols-[1fr_1fr_110px_110px] gap-2 border-b border-hair px-4 py-2.5 text-[13px] last:border-b-0">
                <span>{r.offer.replace(/_/g, " ")}</span>
                <span>{r.feeTier}</span>
                <span className="text-right font-mono text-[12px]">{baht(r.venuePrice)}</span>
                <span className="text-right font-mono text-[12px] font-semibold">{baht(r.netPay)}</span>
              </div>
            ))}
          </div>
          <Link href="/admin/rates" className="font-mono text-[12px] font-semibold text-brand">
            EDIT TIERS AND RATES ON THE RATE CARD →
          </Link>
        </div>
      )}
    </Page>
  );
}
