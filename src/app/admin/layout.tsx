import { LangProvider } from "@/lib/i18n/client";
import { getLang } from "@/lib/i18n/server";
import { requireUser } from "@/server/auth";

/** Founder admin (desktop, light) and founder mobile (/admin/m). Accountants see money exports only. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireUser({ roles: ["founder", "accountant"] });
  const lang = await getLang("en");
  return <LangProvider lang={lang}>{children}</LangProvider>;
}
