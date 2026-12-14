import { route } from "@/lib/api";
import { changeMessage, messageActionSchema } from "@/lib/services/followups";

export const PATCH = route<{ id: string }>(async ({ db, business }, request, { id }) =>
  changeMessage(db, business, id, messageActionSchema.parse(await request.json())));
