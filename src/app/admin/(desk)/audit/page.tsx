import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, gte, ilike, lt, sql, type SQL } from "drizzle-orm";
import { accessLog, changeLog, people, users } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { requireUser, withAuth } from "@/server/auth";
import { addDays, bkkParts, isoDate } from "@/lib/time";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Audit log" };

type SP = { log?: string; table?: string; record?: string; user?: string; from?: string; to?: string; kind?: string; page?: string };
const PAGE = 150;

function when(d: Date) {
  const p = bkkParts(d);
  return `${isoDate(p.y, p.m, p.d)} ${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`;
}
function short(v: unknown) {
  if (v === null || v === undefined) return "—";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 140 ? s.slice(0, 140) + "…" : s;
}

/** Audit log — change_log (every change to every record) and access_log (sign-ins, ID/bank views, exports). Founders only. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser({ roles: ["founder"] });
  const sp = await searchParams;
  const log = sp.log === "access" ? "access" : "changes";
  const page = Math.max(0, Number(sp.page ?? 0) || 0);
  const date = (s?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s ?? "") ? s! : null);
  const from = date(sp.from);
  const to = date(sp.to);
  const d = await withAuth(async (tx) => {
    const staff = await tx.select({ id: users.id, name: users.name, email: users.email }).from(users);
    const names = new Map(staff.map((u) => [u.id, u.name]));
    const userIds = sp.user ? staff.filter((u) => u.name.toLowerCase().includes(sp.user!.toLowerCase()) || u.email.toLowerCase().includes(sp.user!.toLowerCase())).map((u) => u.id) : null;
    if (log === "changes") {
      const w: (SQL | undefined)[] = [
        sp.table ? eq(changeLog.tableName, sp.table) : undefined,
        sp.record ? ilike(changeLog.recordId, `${sp.record.trim()}%`) : undefined,
        userIds ? (userIds.length ? sql`${changeLog.byUserId} = any(${sql`array[${sql.join(userIds.map((x) => sql`${x}`), sql`,`)}]::uuid[]`})` : sql`false`) : undefined,
        from ? gte(changeLog.at, new Date(`${from}T00:00:00+07:00`)) : undefined,
        to ? lt(changeLog.at, new Date(`${addDays(to, 1)}T00:00:00+07:00`)) : undefined,
      ];
      const rows = await tx.select().from(changeLog).where(and(...w)).orderBy(desc(changeLog.id)).limit(PAGE).offset(page * PAGE);
      const tables = await tx.execute<{ t: string }>(sql`select distinct table_name as t from change_log order by 1`);
      return { rows, access: [], tables: tables.map((t) => t.t), names, persons: new Map<string, string>() };
    }
    const w: (SQL | undefined)[] = [
      sp.kind ? eq(accessLog.kind, sp.kind) : undefined,
      userIds ? (userIds.length ? sql`${accessLog.userId} = any(${sql`array[${sql.join(userIds.map((x) => sql`${x}`), sql`,`)}]::uuid[]`})` : sql`false`) : undefined,
      from ? gte(accessLog.at, new Date(`${from}T00:00:00+07:00`)) : undefined,
      to ? lt(accessLog.at, new Date(`${addDays(to, 1)}T00:00:00+07:00`)) : undefined,
    ];
    const access = await tx.select().from(accessLog).where(and(...w)).orderBy(desc(accessLog.id)).limit(PAGE).offset(page * PAGE);
    const pids = [...new Set(access.map((a) => a.personId).filter((x): x is string => !!x))];
    const ps = pids.length ? await tx.select({ id: people.id, n: people.nickname }).from(people).where(sql`${people.id} = any(${sql`array[${sql.join(pids.map((x) => sql`${x}`), sql`,`)}]::uuid[]`})`) : [];
    return { rows: [], access, tables: [], names, persons: new Map(ps.map((p) => [p.id, p.n])) };
  });
  const q = (o: Partial<SP>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...o })) if (v) u.set(k, String(v));
    return `/admin/audit?${u.toString()}`;
  };
  const input = "h-10 border-[1.5px] border-edge bg-white px-2.5 text-[13px]";
  return (
    <Page>
      <div className="flex items-end justify-between">
        <div>
          <Link href="/admin/settings" className="font-mono text-[11px] font-semibold text-muted">
            ← SETTINGS
          </Link>
          <div className="display text-[56px] leading-none">AUDIT LOG</div>
          <div className="text-[14px] text-muted">Every change with who, when, before / after and reason. Sign-ins, ID / bank views and exports. Never edited or deleted.</div>
        </div>
      </div>
      <div className="flex border-b-2 border-ink">
        <Link href="/admin/audit?log=changes" className={cn("px-4 py-2.5 text-[14px] font-semibold", log === "changes" && "bg-ink text-white")}>
          Changes
        </Link>
        <Link href="/admin/audit?log=access" className={cn("px-4 py-2.5 text-[14px] font-semibold", log === "access" && "bg-ink text-white")}>
          Sign-ins, views and exports
        </Link>
      </div>
      <form className="flex flex-wrap items-end gap-2" action="/admin/audit">
        <input type="hidden" name="log" value={log} />
        {log === "changes" ? (
          <>
            <select name="table" defaultValue={sp.table ?? ""} className={input}>
              <option value="">All tables</option>
              {d.tables.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <input name="record" defaultValue={sp.record ?? ""} placeholder="Record id" className={cn(input, "w-72 font-mono")} />
          </>
        ) : (
          <select name="kind" defaultValue={sp.kind ?? ""} className={input}>
            <option value="">All kinds</option>
            {["sign_in", "sign_in_failed", "sign_out", "view_payee", "view_id_copy", "view_bank_book", "export"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        )}
        <input name="user" defaultValue={sp.user ?? ""} placeholder="User name or email" className={cn(input, "w-48")} />
        <input type="date" name="from" defaultValue={from ?? ""} className={input} />
        <input type="date" name="to" defaultValue={to ?? ""} className={input} />
        <button className="h-10 bg-ink px-4 text-[13px] font-semibold text-white">Filter</button>
        <Link href={`/admin/audit?log=${log}`} className="font-mono text-[11px] font-semibold text-muted">
          CLEAR
        </Link>
      </form>
      <div className="overflow-x-auto border border-line bg-white">
        {log === "changes" ? (
          <div className="min-w-[1000px]">
            <div className="grid gap-2.5 border-b border-line px-4 py-2.5 label" style={{ gridTemplateColumns: "130px 120px 150px 190px 110px minmax(0,1fr) minmax(0,1fr) 150px", fontSize: 10.5 }}>
              <span>WHEN</span>
              <span>WHO</span>
              <span>TABLE</span>
              <span>RECORD</span>
              <span>FIELD</span>
              <span>BEFORE</span>
              <span>AFTER</span>
              <span>REASON</span>
            </div>
            {d.rows.map((r) => (
              <div key={r.id} className="grid items-start gap-2.5 border-b border-hair px-4 py-2 text-[12px]" style={{ gridTemplateColumns: "130px 120px 150px 190px 110px minmax(0,1fr) minmax(0,1fr) 150px" }}>
                <span className="font-mono text-[11px]">{when(r.at)}</span>
                <span className="truncate">{r.byUserId ? (d.names.get(r.byUserId) ?? "—") : "system"}</span>
                <Link href={q({ table: r.tableName, page: undefined })} className="truncate font-mono text-[11px]">
                  {r.tableName}
                </Link>
                <Link href={q({ table: r.tableName, record: r.recordId, page: undefined })} className="truncate font-mono text-[11px] text-brand">
                  {r.recordId}
                </Link>
                <span className="truncate font-mono text-[11px] font-semibold">{r.field ?? r.op}</span>
                <span className="break-all font-mono text-[11px] text-muted">{short(r.before)}</span>
                <span className="break-all font-mono text-[11px]">{short(r.after)}</span>
                <span className="text-[11px] text-muted">{r.reason ?? ""}</span>
              </div>
            ))}
            {!d.rows.length && <div className="p-4 text-[13px] text-muted">No changes match.</div>}
          </div>
        ) : (
          <div className="min-w-[800px]">
            <div className="grid gap-2.5 border-b border-line px-4 py-2.5 label" style={{ gridTemplateColumns: "130px 150px 140px 140px minmax(0,1fr) 120px", fontSize: 10.5 }}>
              <span>WHEN</span>
              <span>WHO</span>
              <span>KIND</span>
              <span>PERSON</span>
              <span>DETAIL</span>
              <span>IP</span>
            </div>
            {d.access.map((a) => (
              <div key={a.id} className="grid items-center gap-2.5 border-b border-hair px-4 py-2 text-[12px]" style={{ gridTemplateColumns: "130px 150px 140px 140px minmax(0,1fr) 120px" }}>
                <span className="font-mono text-[11px]">{when(a.at)}</span>
                <span className="truncate">{a.userId ? (d.names.get(a.userId) ?? "—") : "—"}</span>
                <span className={cn("font-mono text-[11px] font-semibold", a.kind.startsWith("view") || a.kind === "export" ? "text-brand" : a.kind === "sign_in_failed" ? "text-warn-ink" : "")}>{a.kind}</span>
                <span className="truncate">{a.personId ? (d.persons.get(a.personId) ?? a.personId.slice(0, 8)) : ""}</span>
                <span className="truncate text-muted">{a.detail ?? ""}</span>
                <span className="font-mono text-[11px] text-muted">{a.ip ?? ""}</span>
              </div>
            ))}
            {!d.access.length && <div className="p-4 text-[13px] text-muted">Nothing matches.</div>}
          </div>
        )}
      </div>
      <div className="flex gap-4 font-mono text-[12px] font-semibold">
        {page > 0 && <Link href={q({ page: String(page - 1) })}>← NEWER</Link>}
        {(log === "changes" ? d.rows.length : d.access.length) === PAGE && <Link href={q({ page: String(page + 1) })}>OLDER →</Link>}
      </div>
    </Page>
  );
}
