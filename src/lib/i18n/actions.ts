"use server";
import { cookies } from "next/headers";
import { LANG_COOKIE } from "./server";

export async function setLang(lang: "th" | "en") {
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
