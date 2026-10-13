import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { invites, users } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { TeamManager, type TeamMember } from "@/components/venue/team";
import { withAuth } from "@/server/auth";
import { requireVenueManager } from "../_lib/data";

export const metadata = { title: "Team" };

const RANK = { owner: 0, manager: 1, front_of_house: 2 } as const;

/** V9 — Venue team. Owners invite, change roles and remove; managers see the list. */
export default async function TeamPage() {
  const u = await requireVenueManager();
  const owner = u.venueRole === "owner";
  const data = await withAuth(async (tx) => {
    const team = await tx
      .select({ id: users.id, name: users.name, email: users.email, venueRole: users.venueRole, status: users.status })
      .from(users)
      .where(and(eq(users.venueId, u.venueId), isNull(users.deletedAt)))
      .orderBy(asc(users.createdAt));
    const open = owner
      ? await tx
          .select({ id: invites.id, email: invites.email, name: invites.name, venueRole: invites.venueRole, expiresAt: invites.expiresAt })
          .from(invites)
          .where(and(eq(invites.venueId, u.venueId), isNull(invites.acceptedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date())))
          .orderBy(asc(invites.createdAt))
      : [];
    return { team, open };
  });
  const members: TeamMember[] = [
    ...data.team
      .filter((m) => m.venueRole)
      .sort((a, b) => RANK[a.venueRole!] - RANK[b.venueRole!])
      .map((m) => ({ id: m.id, name: m.name, email: m.email ?? "", role: m.venueRole!, status: m.status, you: m.id === u.id })),
    ...data.open.map((i) => ({
      id: i.id,
      name: i.name || i.email.split("@")[0],
      email: i.email,
      role: i.venueRole ?? "front_of_house",
      status: "invited",
      you: false,
      invite: true,
    })),
  ];
  return (
    <Page>
      <TeamManager members={members} canManage={owner} />
    </Page>
  );
}
