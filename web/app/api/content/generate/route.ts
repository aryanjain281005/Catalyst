import { route } from "@/lib/api";
import { contentRequestSchema, createContent } from "@/lib/services/content";

export const maxDuration = 60;

export const POST = route(async ({ db, business }, request) => createContent(db, business, contentRequestSchema.parse(await request.json())), { ai: true });
