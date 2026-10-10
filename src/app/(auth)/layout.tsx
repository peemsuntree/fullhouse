import { LangProvider } from "@/lib/i18n/client";
import { getLang } from "@/lib/i18n/server";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang("th");
  return <LangProvider lang={lang}>{children}</LangProvider>;
}
