import { route } from "@/lib/api";
import { moveOrder, orderStatusSchema } from "@/lib/services/quotes";

export const PATCH = route<{ id: string }>(async ({ db }, request, { id }) => moveOrder(db, id, orderStatusSchema.parse(await request.json()).status));
