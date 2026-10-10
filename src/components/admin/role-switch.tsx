import { switchRole } from "@/server/actions/auth";

/** FOUNDER | PIC ⇄ switch for founders who also run nights. */
export function RoleSwitch({ current, compact }: { current: "founder" | "pic"; compact?: boolean }) {
  const cell = `flex items-center justify-center font-mono text-[11px] font-semibold ${compact ? "h-[34px]" : "h-11"}`;
  return (
    <div className="grid grid-cols-2 border-[1.5px] border-ink">
      <form action={switchRole.bind(null, "founder")}>
        <button className={`${cell} w-full ${current === "founder" ? "bg-ink text-white" : "text-ink"}`}>FOUNDER</button>
      </form>
      <form action={switchRole.bind(null, "pic")}>
        <button className={`${cell} w-full ${current === "pic" ? "bg-ink text-white" : "text-ink"}`}>PIC ⇄</button>
      </form>
    </div>
  );
}
