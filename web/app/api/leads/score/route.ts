import { route } from "@/lib/api";
import { scoreUnscored } from "@/lib/services/leads";

export const maxDuration = 60;

/** Scores every lead that has no score yet. */
export const POST = route(async ({ db }) => ({ scored: await scoreUnscored(db) }));
