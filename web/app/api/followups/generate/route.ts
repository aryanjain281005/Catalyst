import { route } from "@/lib/api";
import { draftFollowups, draftSchema } from "@/lib/services/followups";

export const maxDuration = 60;

export const POST = route(async ({ db, business }, request) => draftFollowups(db, business, draftSchema.parse(await request.json())), { ai: true });
