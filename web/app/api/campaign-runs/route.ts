import { route } from "@/lib/api";
import { startRun, startRunSchema } from "@/lib/services/campaigns";

export const POST = route(async ({ db }, request) => startRun(db, startRunSchema.parse(await request.json())));
