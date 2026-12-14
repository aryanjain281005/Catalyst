import { route } from "@/lib/api";
import { decide, decisionSchema } from "@/lib/services/extraction";

export const PATCH = route<{ id: string }>(async ({ db, business }, request, { id }) => decide(db, business, id, decisionSchema.parse(await request.json())));
