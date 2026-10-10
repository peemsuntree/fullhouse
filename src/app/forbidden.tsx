import Link from "next/link";
import { Logo } from "@/components/ui";

export default function Forbidden() {
  return (
    <div className="flex min-h-dvh flex-col justify-between bg-brand p-6 text-white">
      <Logo white width={120} />
      <div>
        <div className="display text-[96px] leading-[0.85]">403</div>
        <div className="display mt-2 text-[40px] leading-none">NOT FOR YOUR ROLE.</div>
        <p className="mt-3 max-w-[420px] text-[15px] leading-relaxed">
          Your account can&apos;t open this page. If you think it should, ask a Full House founder or your venue owner.
        </p>
      </div>
      <Link href="/" className="display flex h-14 items-center justify-center bg-ink text-[20px] text-white">
        BACK TO MY APP
      </Link>
    </div>
  );
}
