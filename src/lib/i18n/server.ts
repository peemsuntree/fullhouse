import "server-only";
import { cookies } from "next/headers";
import type { Lang } from "@/lib/time";

export const LANG_COOKIE = "fh_lang";

/**
 * Thai and English. KOL and PIC screens default to Thai; venue, door and
 * founder screens default to English. The TH / EN toggle sets a cookie.
 * Strings live inline: t("ไทย", "English").
 */
export async function getLang(fallback: Lang = "en"): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return v === "th" || v === "en" ? v : fallback;
}

export type T = (th: string, en: string) => string;

export async function getT(fallback: Lang = "en"): Promise<{ lang: Lang; t: T }> {
  const lang = await getLang(fallback);
  return { lang, t: (th, en) => (lang === "th" ? th : en) };
}
