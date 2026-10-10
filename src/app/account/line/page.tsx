import Link from "next/link";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { users } from "@/db/schema";
import { withSystem } from "@/db";
import { homeFor, requireUser } from "@/server/auth";
import { lineConfig, linkCodeFor, unlinkLine } from "@/server/line";
import { getT } from "@/lib/i18n/server";
import { LangProvider } from "@/lib/i18n/client";
import { fmtTime } from "@/lib/time";
import { Badge, Display, Label } from "@/components/ui";
import { AutoRefresh } from "./refresh";

export const metadata = { title: "LINE" };

async function unlink() {
  "use server";
  const u = await requireUser({ active: false });
  await unlinkLine(u.id);
  revalidatePath("/account/line");
}

/** Link the Full House LINE Official Account (alerts by LINE). */
export default async function LinePage() {
  const u = await requireUser({ active: false });
  const { t, lang } = await getT(u.role === "kol" || u.role === "pic" ? "th" : "en");
  const [me] = await withSystem({ userId: u.id }, (tx) => tx.select({ lineUserId: users.lineUserId }).from(users).where(eq(users.id, u.id)));
  const linked = !!me?.lineUserId;
  const code = linked ? null : await linkCodeFor(u.id);
  const { addFriendUrl } = lineConfig();

  return (
    <LangProvider lang={lang}>
      <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col gap-4 bg-paper px-4 pb-10 pt-5">
        <Link href={homeFor(u)} className="label">
          ← {t("กลับ", "BACK")}
        </Link>
        <div className="flex items-end justify-between">
          <Display size={52}>LINE</Display>
          {linked ? <Badge tone="okSoft">{t("เชื่อมแล้ว ✓", "LINKED ✓")}</Badge> : <Badge tone="neutral">{t("ยังไม่เชื่อม", "NOT LINKED")}</Badge>}
        </div>

        {linked ? (
          <form action={unlink}>
            <button className="h-12 w-full border-[1.5px] border-edge bg-white text-[15px] font-semibold text-ink">{t("ยกเลิกการเชื่อม", "Unlink")}</button>
          </form>
        ) : (
          <>
            <div className="flex flex-col border border-line bg-white">
              <div className="flex items-center justify-between gap-3 border-b border-hair p-4">
                <div>
                  <Label>1</Label>
                  <div className="text-[15px] font-semibold">{t("เพิ่มเพื่อน Full House", "Add Full House")}</div>
                </div>
                {addFriendUrl ? (
                  <a href={addFriendUrl} className="flex h-11 items-center bg-line-app px-4 text-[15px] font-bold text-white">
                    LINE
                  </a>
                ) : (
                  <span className="font-mono text-[11px] text-faint">LINE OA</span>
                )}
              </div>
              <div className="flex flex-col gap-2 p-4">
                <Label>2 · {t("ส่งรหัสนี้ในแชท", "SEND THIS CODE IN THE CHAT")}</Label>
                <div className="display select-all text-[56px] leading-none tracking-wide">{code!.code}</div>
                <span className="font-mono text-[11px] text-muted">
                  {t("ใช้ได้ถึง", "VALID UNTIL")} {fmtTime(code!.expiresAt)}
                </span>
              </div>
            </div>
            <AutoRefresh />
          </>
        )}
      </div>
    </LangProvider>
  );
}
