import { redirect } from "next/navigation";
import { getAuth } from "@/server/auth";

/** Printable documents (D1 invoice, D2 receipt, D3 50 ทวิ). Access is decided per document under RLS. */
export default async function DocsLayout({ children }: { children: React.ReactNode }) {
  if (!(await getAuth())) redirect("/sign-in");
  return <>{children}</>;
}
