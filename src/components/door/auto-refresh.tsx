"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Keeps the door list in sync with the PIC: refreshes server data every ~20s while visible. */
export function AutoRefresh({ ms = 20_000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const id = window.setInterval(tick, ms);
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, ms]);
  return null;
}
