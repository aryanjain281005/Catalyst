import { route } from "@/lib/api";
import { rulesSchema, saveRules } from "@/lib/services/settings";

export const PUT = route(async ({ db }, request) => saveRules(db, rulesSchema.parse(await request.json())));
