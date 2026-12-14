import { route } from "@/lib/api";
import { versionsSchema, writeVersions } from "@/lib/services/message-tests";

export const maxDuration = 60;

export const POST = route(async ({ db, business }, request) => writeVersions(db, business, versionsSchema.parse(await request.json())), { ai: true });
