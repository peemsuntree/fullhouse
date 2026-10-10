"use client";
import { createContext, useContext } from "react";
import type { Lang } from "@/lib/time";

const LangContext = createContext<Lang>("en");

export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext value={lang}>{children}</LangContext>;
}

export function useLang(): Lang {
  return useContext(LangContext);
}

/** const t = useT(); t("ไทย", "English") */
export function useT() {
  const lang = useContext(LangContext);
  return (th: string, en: string) => (lang === "th" ? th : en);
}
