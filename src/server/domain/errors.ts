/** A rule was broken — message is safe to show to the user. */
export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleError";
  }
}

/**
 * Wrap a server action body: RuleErrors become { error } for the UI,
 * everything else rethrows (redirect/forbidden/notFound must pass through).
 */
export async function attempt<T>(fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof RuleError) return { error: e.message };
    const code = (e as { code?: string })?.code;
    if (code === "23505") return { error: "Already exists — this would create a duplicate." };
    if (code === "42501") return { error: "You don't have access to do that." };
    throw e;
  }
}
