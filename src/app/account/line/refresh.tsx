"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-check every 5 s while waiting for the code to arrive in the chat. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [router]);
  return null;
}
