import Link from "next/link";
import { Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col justify-between bg-paper p-6">
      <Logo width={120} />
      <div>
        <div className="display text-[96px] leading-[0.85] text-brand">404</div>
        <div className="display mt-2 text-[40px] leading-none">NOTHING HERE.</div>
        <p className="mt-3 max-w-[420px] text-[15px] text-muted">The page moved or never existed.</p>
      </div>
      <Link href="/" className="display flex h-14 items-center justify-center bg-ink text-[20px] text-white">
        BACK TO MY APP
      </Link>
    </div>
  );
}
