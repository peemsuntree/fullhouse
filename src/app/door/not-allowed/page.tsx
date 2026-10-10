import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { users, venues } from "@/db/schema";
import { Photo } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { withAuth } from "@/server/auth";
import { doorCheck } from "@/server/actions/door";

export const metadata = { title: "Not allowed" };

/** H2 · Not allowed — full red screen. Never shows the reason. */
export default async function NotAllowed({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const { t } = await getT("en");
  const matches = await doorCheck(q);
  if (!matches.length) redirect("/door");
  const pic = await withAuth(async (tx, u) => {
    if (!u.venueId) return null;
    const [v] = await tx.select({ picUserId: venues.picUserId }).from(venues).where(eq(venues.id, u.venueId));
    if (!v?.picUserId) return null;
    const [p] = await tx.select({ name: users.name, phone: users.phone }).from(users).where(eq(users.id, v.picUserId));
    return p ?? null;
  });

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-brand text-white">
      <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col gap-4 px-4 pb-8 pt-4">
        <div className="flex h-12 items-center gap-2.5 bg-white px-3.5 text-ink">
          <span className="text-muted">⌕</span>
          <span className="truncate text-[15px] font-semibold">{q}</span>
        </div>
        <div className="display text-center text-[180px] leading-[0.9]">✕</div>
        <div className="display text-[76px] leading-[0.95]">
          {t("ห้าม", "NOT")}
          <br />
          {t("เข้า.", "ALLOWED.")}
        </div>
        {matches.map((m) => (
          <div key={m.personId} className="flex items-center gap-3 bg-white p-3 text-ink">
            <Photo src={m.photo} className="h-16 w-16 shrink-0" />
            <div className="min-w-0">
              <div className="display truncate text-[32px] leading-none">{m.nickname}</div>
              {m.ig && <div className="mt-1 truncate font-mono text-[12px] font-medium text-muted">@{m.ig}</div>}
            </div>
          </div>
        ))}
        <div className="text-[15px] leading-snug">
          {t(
            "คนนี้เช็คอินไม่ได้ที่ร้านไหนของ Full House · อย่าคุยเรื่องเหตุผล — โทรหา PIC",
            "This person can't be checked in at any Full House venue. Don't discuss the reason — call your PIC.",
          )}
        </div>
        <div className="mt-auto grid grid-cols-2 gap-2">
          {pic?.phone ? (
            <a href={`tel:${pic.phone.replace(/\s/g, "")}`} className="display flex h-14 items-center justify-center bg-white text-[20px] text-brand">
              {t("โทรหา PIC", "CALL PIC")}
            </a>
          ) : (
            <span className="display flex h-14 items-center justify-center bg-white/70 text-[20px] text-brand">{t("ไม่มีเบอร์ PIC", "NO PIC NUMBER")}</span>
          )}
          <Link href="/door" className="display flex h-14 items-center justify-center bg-ink text-[20px] text-white">
            {t("กลับรายชื่อ", "BACK TO LIST")}
          </Link>
        </div>
        {pic && (
          <div className="text-center font-mono text-[11px] font-medium text-white/80">
            PIC · {pic.name}
            {pic.phone ? ` · ${pic.phone}` : ""}
          </div>
        )}
      </div>
    </div>
  );
}
