import { redirect } from "next/navigation";

/** Payments received now lives in Billing → Payments. */
export default async function ReceiptsRedirect({ searchParams }: { searchParams: Promise<{ i?: string }> }) {
  const { i } = await searchParams;
  redirect(`/admin/money/billing?tab=payments${i ? `&i=${encodeURIComponent(i)}` : ""}`);
}
