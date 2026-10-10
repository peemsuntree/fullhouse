import { LangProvider } from "@/lib/i18n/client";
import { getLang } from "@/lib/i18n/server";
import { requireUser } from "@/server/auth";

export const metadata = { title: "KOL" };

/**
 * KOL app (K0–K8). Thai by default, phone first: a centred 480px column on
 * larger screens. Pending applicants may only reach /kol/apply — the (app)
 * group and the onboarding/brief pages require an active account.
 */
export default async function KolLayout({ children }: { children: React.ReactNode }) {
  await requireUser({ roles: ["kol"], active: false });
  const lang = await getLang("th");
  return (
    <LangProvider lang={lang}>
      <div className="min-h-dvh bg-canvas">
        <div className="relative mx-auto min-h-dvh w-full max-w-[480px] bg-paper text-ink sm:shadow-[0_0_60px_rgba(20,17,17,.12)]">{children}</div>
      </div>
    </LangProvider>
  );
}
