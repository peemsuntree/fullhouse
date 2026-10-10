import Link from "next/link";
import { and, desc, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { notifications } from "@/db/schema";
import { requireUser, withAuth, homeFor } from "@/server/auth";
import { getT } from "@/lib/i18n/server";
import { LangProvider } from "@/lib/i18n/client";
import { fmtNight, fmtTime, bkkToday } from "@/lib/time";
import { Display, Label, Empty } from "@/components/ui";

export const metadata = { title: "Notifications" };

async function markAllRead() {
  "use server";
  const u = await requireUser({ active: false });
  await withAuth((tx) =>
    tx.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, u.id), isNull(notifications.readAt))),
  );
  revalidatePath("/notifications");
}

/** In-app copy of every email / LINE notification, for every role. */
export default async function NotificationsPage() {
  const u = await requireUser({ active: false });
  const { t, lang } = await getT(u.role === "kol" || u.role === "pic" ? "th" : "en");
  const rows = await withAuth((tx) =>
    tx.select().from(notifications).where(eq(notifications.userId, u.id)).orderBy(desc(notifications.createdAt)).limit(100),
  );
  const unread = rows.filter((r) => !r.readAt).length;
  return (
    <LangProvider lang={lang}>
      <div className="mx-auto flex min-h-dvh max-w-[640px] flex-col gap-3.5 bg-paper px-4 pb-10 pt-5">
        <div className="flex items-center justify-between">
          <Link href={homeFor(u)} className="label">
            ← {t("กลับ", "BACK")}
          </Link>
          {unread > 0 && (
            <form action={markAllRead}>
              <button className="font-mono text-[11px] font-semibold text-brand">{t("อ่านทั้งหมด", "MARK ALL READ")}</button>
            </form>
          )}
        </div>
        <div>
          <Label>{t(`ยังไม่อ่าน ${unread}`, `${unread} UNREAD`)}</Label>
          <Display size={44}>{t("การแจ้งเตือน", "NOTIFICATIONS")}</Display>
        </div>
        {rows.length === 0 ? (
          <Empty title={t("ยังไม่มี", "NOTHING YET")}>{t("เราจะแจ้งทางอีเมลและ LINE ด้วย", "We also send these by email and LINE.")}</Empty>
        ) : (
          <div className="border border-line bg-white">
            {rows.map((n) => {
              const d = new Date(n.createdAt);
              const day = d.toISOString().slice(0, 10);
              const inner = (
                <div className="flex gap-3 border-b border-hair px-3.5 py-3 last:border-b-0">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 ${n.readAt ? "bg-transparent" : "bg-brand"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-semibold">{n.title}</div>
                    {n.body && <div className="text-[13px] leading-snug text-muted">{n.body}</div>}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-medium text-muted">
                    {day === bkkToday() ? fmtTime(d) : fmtNight(day, lang, { dow: false })}
                  </span>
                </div>
              );
              return n.link ? (
                <Link key={n.id} href={n.link} className="block hover:bg-paper">
                  {inner}
                </Link>
              ) : (
                <div key={n.id}>{inner}</div>
              );
            })}
          </div>
        )}
      </div>
    </LangProvider>
  );
}
