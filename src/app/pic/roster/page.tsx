import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { Badge, Photo, type Tone } from "@/components/ui";
import { PageHeader } from "@/components/shell/page-header";
import { RosterFilters } from "@/components/pic/roster-filters";
import { PersonEditor } from "@/components/pic/person-editor";
import { RouteDrawer } from "@/components/pic/route-drawer";
import { AddPersonForm } from "@/components/pic/add-person-form";
import { getT } from "@/lib/i18n/server";
import { fmtNight } from "@/lib/time";
import { followersShort } from "@/lib/money";
import { withAuth } from "@/server/auth";
import { cn } from "@/lib/cn";
import { loadPerson, loadRoster, PAGE_SIZE } from "../_lib/roster";

export const metadata = { title: "Roster" };

const LIST_LABEL: Record<string, string> = { main: "Main", kol: "KOL", ff: "F&F", reserve: "Reserve" };
const STATUS_TONE: Record<string, Tone> = {
  new: "brandSoft",
  contacted: "neutral",
  confirmed: "outline",
  active: "okSoft",
  inactive: "neutral",
  blacklisted: "brand",
};

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** P7 · Roster (+ P8 edit / add panel on desktop). No ID / tax / bank; can't blacklist; tiers set by founders. */
export default async function RosterPage(props: PageProps<"/pic/roster">) {
  const sp = await props.searchParams;
  const { t, lang } = await getT("th");
  const filters = {
    q: one(sp.q),
    list: one(sp.list),
    type: one(sp.type),
    status: one(sp.status),
    rest: one(sp.rest),
    mine: one(sp.mine),
    page: Number(one(sp.page) ?? 1) || 1,
  };
  const selId = one(sp.sel);
  const adding = one(sp.mode) === "add";
  const { roster, person } = await withAuth(async (tx, u) => ({
    roster: await loadRoster(tx, u, filters),
    person: selId && !adding ? await loadPerson(tx, selId) : null,
  }));

  const qs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") p.set(k, v);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `/pic/roster?${s}` : "/pic/roster";
  };
  const closeHref = qs({ sel: null, mode: null });
  const panel = adding || !!person;
  const lists = (l: string[]) => ["main", "kol", "ff", "reserve"].filter((x) => l.includes(x)).map((x) => LIST_LABEL[x]).join(" · ");
  const last = (d: string | null) => (d ? fmtNight(d, lang, { dow: false }) : "—");
  const cols = "44px minmax(0,1.3fr) minmax(0,1fr) 70px 100px 80px 70px";

  return (
    <Page className="relative">
      <div className="grid gap-5">
        <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
          <PageHeader
            kicker={<span className="hidden lg:inline">{t("ทุกคนในระบบ · ยกเว้นข้อมูลบัตรและบัญชี", "Everyone in the roster · no ID or bank details")}</span>}
            title={
              <>
                ROSTER <span className="hidden text-faint lg:inline">{roster.all}</span>
              </>
            }
            right={
              <>
                <span className="font-mono text-[12px] font-medium text-muted lg:hidden">{t(`${roster.all} คน`, `${roster.all} people`)}</span>
                <Link href={qs({ mode: "add", sel: null })} className="display hidden h-[46px] items-center bg-brand px-[18px] text-[18px] text-white lg:flex">
                  + {t("เพิ่มคน", "ADD PERSON")}
                </Link>
              </>
            }
          />
          <RosterFilters types={roster.types} />

          {/* desktop table */}
          <div className="hidden border border-line bg-white lg:block">
            <div className="label grid gap-2.5 border-b border-line px-4 py-2.5" style={{ gridTemplateColumns: cols, fontSize: 10.5 }}>
              <span />
              <span>{t("คน · LIST", "PERSON · LIST")}</span>
              <span>TYPE</span>
              <span className="text-right">FOLLOW.</span>
              <span>STATUS</span>
              <span>LAST</span>
              <span>PIC</span>
            </div>
            {roster.rows.map((p) => (
              <Link
                key={p.id}
                href={qs({ sel: p.id, mode: null })}
                scroll={false}
                className={cn("grid items-center gap-2.5 border-b border-hair px-4 py-[9px] text-[13px] last:border-b-0 hover:bg-paper", p.id === selId && "bg-brand-soft hover:bg-brand-soft")}
                style={{ gridTemplateColumns: cols }}
              >
                <Photo src={p.photo} className="h-10 w-10" />
                <div className="flex min-w-0 flex-col gap-px">
                  <div className="flex items-baseline gap-1.5">
                    <span className="display truncate text-[18px]">{p.nickname}</span>
                    <span className="shrink-0 font-mono text-[10px] font-semibold text-muted">{lists(p.lists)}</span>
                  </div>
                  <span className="truncate font-mono text-[11px] font-medium text-muted">@{p.igHandle}</span>
                </div>
                <span className="truncate text-body2">{[p.type, p.subtype].filter(Boolean).join(" · ") || "—"}</span>
                <span className="text-right font-mono text-[12px] font-medium">{followersShort(p.followers)}</span>
                <span>
                  <Badge tone={STATUS_TONE[p.status] ?? "neutral"} size={10.5}>
                    {p.status.charAt(0).toUpperCase() + p.status.slice(1)}
                  </Badge>
                </span>
                <span className="font-mono text-[12px] font-medium">{last(p.last)}</span>
                <span className="truncate">{p.picName ?? "—"}</span>
              </Link>
            ))}
            {roster.rows.length === 0 && <div className="px-4 py-4 text-[13px] text-muted">{t("ไม่พบ", "No one found")}</div>}
            <Pager roster={roster} qs={qs} t={t} />
          </div>

          {/* phone list */}
          <div className="border border-line bg-white lg:hidden">
            {roster.rows.map((p) => (
              <Link key={p.id} href={`/pic/roster/${p.id}`} className="flex items-center gap-3 border-b border-hair px-3.5 py-2.5 last:border-b-0">
                <Photo src={p.photo} className="h-11 w-11 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="display truncate text-[20px]">{p.nickname}</span>
                  <span className="truncate font-mono text-[11px] font-medium text-muted">
                    @{p.igHandle} · {[p.type, p.subtype].filter(Boolean).join(" · ") || lists(p.lists)}
                  </span>
                </div>
                <Badge tone={STATUS_TONE[p.status] ?? "neutral"} size={10}>
                  {p.status.charAt(0).toUpperCase() + p.status.slice(1)}
                </Badge>
              </Link>
            ))}
            {roster.rows.length === 0 && <div className="px-3.5 py-4 text-[13px] text-muted">{t("ไม่พบ", "No one found")}</div>}
            <Pager roster={roster} qs={qs} t={t} />
          </div>
        </div>

        {panel && (
          <RouteDrawer closeHref={closeHref}>
            {adding ? (
              <div className="flex flex-col">
                <div className="flex items-start justify-between gap-3 border-b border-line p-4">
                  <div>
                    <div className="label">{t("เพิ่มคนใหม่", "NEW PERSON")}</div>
                    <div className="display text-[40px]">ADD PERSON</div>
                  </div>
                  <Link href={closeHref} scroll={false} className="p-1 text-[20px] leading-none" aria-label="Close">
                    ✕
                  </Link>
                </div>
                <div className="p-4">
                  <AddPersonForm openHrefBase={qs({ mode: null, sel: "__ID__" })} closeHref={closeHref} types={roster.types} />
                </div>
              </div>
            ) : person ? (
              <PersonEditor key={person.person.id} data={person} closeHref={closeHref} types={roster.types} framed={false} />
            ) : null}
          </RouteDrawer>
        )}
      </div>

      {/* phone FAB */}
      <Link
        href="/pic/roster/new"
        className="display fixed bottom-[92px] right-[18px] z-20 flex h-14 items-center bg-brand px-5 text-[18px] text-white shadow-[0_8px_20px_rgba(214,18,31,.3)] lg:hidden"
      >
        + {t("เพิ่มคน", "ADD")}
      </Link>
    </Page>
  );
}

function Pager({
  roster,
  qs,
  t,
}: {
  roster: { total: number; page: number; pages: number; rows: unknown[] };
  qs: (p: Record<string, string | null>) => string;
  t: (th: string, en: string) => string;
}) {
  const from = roster.total ? (roster.page - 1) * PAGE_SIZE + 1 : 0;
  const to = (roster.page - 1) * PAGE_SIZE + roster.rows.length;
  return (
    <div className="flex items-center justify-between px-4 py-3 font-mono text-[11px] font-medium text-muted">
      <span>{t(`${from}–${to} จาก ${roster.total}`, `${from}–${to} of ${roster.total}`)}</span>
      {roster.pages > 1 && (
        <span className="flex gap-3">
          {roster.page > 1 ? <Link href={qs({ page: String(roster.page - 1) })}>‹</Link> : <span className="opacity-40">‹</span>}
          <span>
            {roster.page} / {roster.pages}
          </span>
          {roster.page < roster.pages ? <Link href={qs({ page: String(roster.page + 1) })}>›</Link> : <span className="opacity-40">›</span>}
        </span>
      )}
    </div>
  );
}
