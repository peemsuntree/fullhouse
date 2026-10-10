"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { Sheet } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { addPersonAction } from "@/server/actions/founder-people";
import { LIST_LABEL, LIST_ORDER } from "./labels";

type ListName = (typeof LIST_ORDER)[number];

/** "+ ADD PERSON" → sheet. Duplicate handles and blacklist matches are refused by addPerson. */
export function AddPersonButton({ pics, types }: { pics: { id: string; name: string }[]; types: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [lists, setLists] = useState<ListName[]>(["kol"]);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="display h-11 bg-brand px-[18px] text-[18px] text-white">
        + ADD PERSON
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="ADD PERSON">
        <form
          className="flex flex-col gap-3"
          action={(fd) => {
            setErr(null);
            const s = (k: string) => String(fd.get(k) ?? "").trim();
            const f = s("followers").replace(/[,\s]/g, "");
            const mult = /k$/i.test(f) ? 1000 : /m$/i.test(f) ? 1_000_000 : 1;
            const followers = f ? Math.round(parseFloat(f) * mult) : null;
            start(async () => {
              const r = await addPersonAction({
                igHandle: s("igHandle"),
                nickname: s("nickname"),
                lists,
                type: s("type") || null,
                subtype: s("subtype") || null,
                gender: s("gender") || null,
                followers: followers && !Number.isNaN(followers) ? followers : null,
                phone: s("phone") || null,
                email: s("email") || null,
                remarks: s("remarks") || null,
                picUserId: s("picUserId") || null,
              });
              if ("error" in r) setErr(r.error);
              else {
                setOpen(false);
                router.push(`/admin/people/${r.id}`);
              }
            });
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="IG HANDLE *">
              <Input name="igHandle" required placeholder="@handle" autoComplete="off" />
            </Field>
            <Field label="NICKNAME *">
              <Input name="nickname" required autoComplete="off" />
            </Field>
          </div>
          <Field label="LISTS">
            <div className="grid grid-cols-4 gap-1.5">
              {LIST_ORDER.map((l) => {
                const on = lists.includes(l);
                return (
                  <button
                    type="button"
                    key={l}
                    onClick={() => setLists((x) => (on ? x.filter((y) => y !== l) : [...x, l]))}
                    className={cn("h-10 border text-[13px] font-semibold", on ? "border-ink bg-ink text-white" : "border-edge bg-white")}
                  >
                    {LIST_LABEL[l]}
                  </button>
                );
              })}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="TYPE">
              <Input name="type" list="fh-types" placeholder="Model, Influencer, DJ…" />
              <datalist id="fh-types">
                {types.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Field>
            <Field label="SUBTYPE">
              <Input name="subtype" placeholder="Fashion, House…" />
            </Field>
            <Field label="FOLLOWERS">
              <Input name="followers" placeholder="48.2K" inputMode="decimal" />
            </Field>
            <Field label="GENDER">
              <Select name="gender" defaultValue="">
                <option value="">—</option>
                <option value="F">F</option>
                <option value="M">M</option>
                <option value="X">Other</option>
              </Select>
            </Field>
            <Field label="PHONE">
              <Input name="phone" inputMode="tel" />
            </Field>
            <Field label="EMAIL">
              <Input name="email" type="email" />
            </Field>
          </div>
          <Field label="PIC">
            <Select name="picUserId" defaultValue="">
              <option value="">No PIC</option>
              {pics.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="REMARKS">
            <Textarea name="remarks" />
          </Field>
          {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
          <Button display size="lg" type="submit" disabled={pending}>
            {pending ? "ADDING…" : "ADD TO ROSTER"}
          </Button>
          <span className="text-[12px] text-muted">Starts as New. Handles can&apos;t repeat; a blacklist match is refused.</span>
        </form>
      </Sheet>
    </>
  );
}
