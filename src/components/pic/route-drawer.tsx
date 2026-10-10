"use client";
import { useRouter } from "next/navigation";
import { Drawer } from "@/components/ui/client";

/** Right drawer driven by the URL (?sel= / ?mode=add); closing goes back to the list. */
export function RouteDrawer({ closeHref, children }: { closeHref: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <Drawer open bare width={480} onClose={() => router.push(closeHref, { scroll: false })}>
      {children}
    </Drawer>
  );
}
