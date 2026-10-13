"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { endSession, homeFor, setActingAs, signInBlocked, startSession, verifyPassword } from "@/server/auth";

export type AuthState = { error?: string } | undefined;

const SignIn = z.object({ email: z.string().email(), password: z.string().min(1), staff: z.string().optional() });

/** Email + password sign-in (both the main and the staff sign-in). */
export async function signInWithPassword(_prev: AuthState, form: FormData): Promise<AuthState> {
  const parsed = SignIn.safeParse({ email: form.get("email"), password: form.get("password"), staff: form.get("staff") ?? undefined });
  if (!parsed.success) return { error: "Enter your email and password" };
  if (await signInBlocked(parsed.data.email)) return { error: "Too many attempts — try again in 15 minutes" };
  const u = await verifyPassword(parsed.data.email, parsed.data.password);
  if (!u) return { error: "Email or password is wrong" };
  if (u.role === "kol") return { error: "KOLs sign in with LINE" };
  const isStaff = u.role === "founder" || u.role === "pic" || u.role === "accountant";
  if (parsed.data.staff && !isStaff) return { error: "This sign-in is for Full House staff — use the main sign-in" };
  if (!parsed.data.staff && isStaff) return { error: "Full House staff sign in at /staff/sign-in" };
  await startSession(u.id, "password");
  redirect(homeFor({ role: u.role, actingAs: u.role, venueRole: u.venueRole, status: u.status }));
}

export async function signOut() {
  await endSession();
  redirect("/sign-in");
}

export async function switchRole(role: "founder" | "pic") {
  await setActingAs(role);
  redirect(role === "pic" ? "/pic" : "/admin");
}
