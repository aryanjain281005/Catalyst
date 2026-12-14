import { route } from "@/lib/api";
import { briefRequestSchema, writeBriefs } from "@/lib/services/posters";

export const maxDuration = 60;

export const POST = route(async ({ db, business }, request) => writeBriefs(db, business, briefRequestSchema.parse(await request.json())), { ai: true });
