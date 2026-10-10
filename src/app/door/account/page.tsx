import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { users, venues } from "@/db/schema";
import { withSystem } from "@/db";
import { Facts } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/server/auth";
import { signOut } from "@/server/actions/auth";

export const metadata = { title: "Account" };

/**
 * H5 · Account. The door role can't read its own invited_by / line_user_id
 * columns under RLS, so these few facts about the signed-in user's own row are
 * read as fh_system, filtered to that user only.
 */
export default async function DoorAccount() {
  const u = await requireUser({ roles: ["venue"] });
  const { t, lang } = await getT("en");
  const inviter = alias(users, "inviter");
  const [me] = await withSystem({ userId: u.id }, (tx) =>
    tx
      .select({
        venue: venues.name,
        lineLinked: users.lineUserId,
        inviterName: inviter.name,
        inviterRole: inviter.role,
        inviterVenueRole: inviter.venueRole,
      })
      .from(users)
      .leftJoin(venues, eq(venues.id, users.venueId))
      .leftJoin(inviter, eq(inviter.id, users.invitedBy))
      .where(eq(users.id, u.id)),
  );

  const role =
    u.venueRole === "owner" ? t("เจ้าของ", "Owner") : u.venueRole === "manager" ? t("ผู้จัดการ", "Manager") : t("หน้าประตู", "Front of house");
  const inviterRole = (r: string | null, vr: string | null) =>
    r === "founder" ? "Full House" : r === "pic" ? "PIC" : vr === "owner" ? t("เจ้าของ", "owner") : vr === "manager" ? t("ผู้จัดการ", "manager") : null;
  const invitedBy = me?.inviterName ? `${me.inviterName}${inviterRole(me.inviterRole, me.inviterVenueRole) ? ` (${inviterRole(me.inviterRole, me.inviterVenueRole)})` : ""}` : "—";

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3.5 px-4 pb-8 pt-3 lg:mx-0 lg:gap-5 lg:px-8 lg:pt-7">
      <div className="display text-[44px] leading-none">{t("บัญชี", "ACCOUNT")}</div>
      <div className="flex items-center gap-3 border border-line bg-white p-4">
        <div className="display flex h-12 w-12 shrink-0 items-center justify-center bg-ink text-[24px] text-white">{u.name.slice(0, 1)}</div>
        <div className="min-w-0">
          <div className="truncate text-[17px] font-semibold">{u.name}</div>
          <div className="truncate font-mono text-[12px] font-medium text-muted">{u.email}</div>
        </div>
      </div>
      <Facts
        items={[
          { l: t("ร้าน", "Venue"), v: me?.venue ?? "—" },
          { l: t("บทบาท", "Role"), v: role },
          { l: t("เชิญโดย", "Invited by"), v: invitedBy },
          {
            l: t("แจ้งเตือน LINE", "LINE alerts"),
            v: me?.lineLinked ? t("เชื่อมแล้ว ✓", "Linked ✓") : t("ยังไม่เชื่อม", "Not linked"),
            tone: me?.lineLinked ? "ok" : "muted",
          },
          {
            l: t("ภาษา", "Language"),
            v: (
              <span className="inline-flex items-center gap-2.5">
                {lang === "th" ? "ไทย" : "English"}
                <LangToggle className="-my-1" />
              </span>
            ),
          },
        ]}
      />
      <div className="text-[13px] leading-snug text-muted">
        {u.venueRole === "front_of_house"
          ? t(
              "หน้าประตูเห็นเฉพาะรายชื่อแขกคืนนี้ · ถ้าต้องการสิทธิ์เพิ่ม ติดต่อเจ้าของร้าน",
              "Front of house sees tonight's guest list only. Ask your venue owner if you need more access.",
            )
          : t("รายชื่อหน้าประตูของร้านคุณ · ส่วนอื่นอยู่ในพอร์ทัลร้าน", "Your venue's door list. Everything else is in the venue portal.")}
      </div>
      <form action={signOut}>
        <button className="display h-[52px] w-full border-[1.5px] border-ink bg-white text-[18px] text-ink lg:w-auto lg:px-10">{t("ออกจากระบบ", "SIGN OUT")}</button>
      </form>
    </div>
  );
}
