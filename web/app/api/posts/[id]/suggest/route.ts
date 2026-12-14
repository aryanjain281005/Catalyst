import { route } from "@/lib/api";
import { suggestCaptions, suggestSchema } from "@/lib/services/posts";

export const maxDuration = 60;

export const POST = route<{ id: string }>(async ({ db, business }, request, { id }) => suggestCaptions(db, business, id, suggestSchema.parse(await request.json())), { ai: true });
