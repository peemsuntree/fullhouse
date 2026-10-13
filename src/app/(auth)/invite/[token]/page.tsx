import Link from "next/link";
import { cookies } from "next/headers";
import { Logo } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { LangProvider } from "@/lib/i18n/client";
import { LANG_COOKIE } from "@/lib/i18n/server";
import { findOpenInvite, roleDescription, roleLabel } from "@/server/actions/invites";
import { oauthEnabled } from "@/server/oauth";
import { AcceptForm } from "./accept-form";
import { LineButton } from "@/components/auth/line-button";
import { continueWithProvider } from "./actions";

export const metadata = { title: "Accept invite" };

/** S2 · Accept invite — red full-screen. */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await findOpenInvite(token);
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = c === "th" || c === "en" ? c : inv && (inv.role === "kol" || inv.role === "pic") ? "th" : "en";
  const t = (th: string, en: string) => (lang === "th" ? th : en);

  if (!inv) {
    return (
      <LangProvider lang={lang}>
        <div className="flex min-h-dvh flex-col bg-brand text-white">
          <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col gap-4 px-5 pb-8 pt-5">
            <div className="flex items-center justify-between">
              <Logo white width={120} />
              <LangToggle invert />
            </div>
            <div className="mt-auto display text-[64px] leading-[1.02]">
              {t("ลิงก์นี้", "THIS INVITE")}
              <br />
              {t("หมดอายุแล้ว.", "HAS EXPIRED.")}
            </div>
            <div className="text-[15px] leading-snug">
              {t("ขอลิงก์เชิญใหม่", "Ask for a new invite link.")}
            </div>
            <Link href="/sign-in" className="display flex h-14 items-center justify-center bg-ink text-[20px]">
              {t("ไปหน้าเข้าสู่ระบบ", "GO TO SIGN IN")}
            </Link>
          </div>
        </div>
      </LangProvider>
    );
  }

  const isVenue = inv.role === "venue";
  const inviterRole =
    inv.inviterRole === "founder"
      ? "FULL HOUSE"
      : inv.inviterRole === "venue"
        ? `${(inv.venueName ?? "").toUpperCase()} ${inv.inviterVenueRole === "owner" ? "OWNER" : "MANAGER"}`
        : (inv.inviterRole ?? "").toUpperCase();
  const kicker = `${t("คำเชิญจาก", "INVITE FROM")} ${(inv.inviterName ?? "Full House").toUpperCase()}${inviterRole ? ` · ${inviterRole}` : ""}`;
  const joinLabel = isVenue && inv.venueName ? `${t("เข้าร่วม", "JOIN")} ${inv.venueName.toUpperCase()}` : t("เข้าร่วม FULL HOUSE", "JOIN FULL HOUSE");
  const oauth = oauthEnabled();
  // KOLs: LINE only (above). Venue teams can also use Google or LINE instead of a password.
  const social = inv.role === "venue" && (oauth.google || oauth.line);

  return (
    <LangProvider lang={lang}>
      <div className="flex min-h-dvh flex-col bg-brand text-white">
        <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col gap-4 px-5 pb-8 pt-5 lg:py-12">
          <div className="flex items-center justify-between">
            <Logo white width={120} />
            <LangToggle invert />
          </div>
          <div className="font-mono text-[11px] font-semibold tracking-[.02em]">{kicker}</div>
          <div className="display text-[64px] leading-[1.02] sm:text-[80px]">
            {inv.role === "kol" ? (
              <>
                {t("ยินดี", "WELCOME")}
                <br />
                {t("ต้อนรับสู่", "TO FULL")}
                <br />
                {t("FULL HOUSE.", "HOUSE.")}
              </>
            ) : (
              <>
                {t("คุณอยู่", "YOU'RE")}
                <br />
                {t("ในทีม", "ON THE")}
                <br />
                {t("แล้ว.", "TEAM.")}
              </>
            )}
          </div>

          <div className="bg-white text-ink">
            {[
              ...(inv.venueName ? [{ l: t("ร้าน", "Venue"), v: inv.venueName }] : []),
              { l: t("บทบาทของคุณ", "Your role"), v: roleLabel(inv.role, inv.venueRole, t) },
              { l: t("อีเมล", "Email"), v: <span className="font-mono text-[13px]">{inv.email}</span> },
            ].map((f) => (
              <div key={f.l} className="flex justify-between gap-3 border-b border-hair px-3.5 py-2.5 text-[14px]">
                <span className="text-muted">{f.l}</span>
                <span className="min-w-0 truncate text-right font-semibold">{f.v}</span>
              </div>
            ))}
            <div className="px-3.5 py-3 text-[13px] leading-snug text-body2">{roleDescription(inv.role, inv.venueRole, t)}</div>
          </div>

          {inv.role === "kol" ? (
            <form action={continueWithProvider.bind(null, token, "line")}>
              <LineButton submit label={t("รับคำเชิญด้วย LINE", "Accept with LINE")} />
            </form>
          ) : (
            <AcceptForm token={token} joinLabel={joinLabel} />
          )}

          {social && (
            <>
              <div className="flex items-center gap-2.5 font-mono text-[11px] font-medium">
                <div className="h-px flex-1 bg-white/50" />
                {t("หรือ", "OR")}
                <div className="h-px flex-1 bg-white/50" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                {oauth.line && (
                  <form action={continueWithProvider.bind(null, token, "line")}>
                    <button className="flex h-[52px] w-full items-center justify-center gap-2 bg-line-app text-[15px] font-bold text-white">
                      <span className="flex h-5 w-[26px] items-center justify-center bg-white font-mono text-[8px] font-bold text-line-app">LINE</span>
                      LINE
                    </button>
                  </form>
                )}
                {oauth.google && (
                  <form action={continueWithProvider.bind(null, token, "google")}>
                    <button className="flex h-[52px] w-full items-center justify-center gap-2 bg-white text-[15px] font-semibold text-ink">
                      <span className="flex h-5 w-5 items-center justify-center bg-ink text-[12px] font-bold text-white">G</span>
                      Google
                    </button>
                  </form>
                )}
              </div>
              <div className="text-[12px] leading-snug text-white/85">
                {t(`ใช้บัญชีที่อีเมล ${inv.email}`, `Use the account with ${inv.email}.`)}
              </div>
            </>
          )}

          {isVenue && (
            <div className="mt-auto text-center text-[13px]">{t("จากนั้นเชื่อม LINE เพื่อรับแจ้งเตือน shortlist", "Then link LINE to get shortlist alerts")}</div>
          )}
        </div>
      </div>
    </LangProvider>
  );
}
