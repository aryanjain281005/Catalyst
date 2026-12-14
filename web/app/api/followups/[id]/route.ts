import { route } from "@/lib/api";
import { changeMessage, messageActionSchema } from "@/lib/services/followups";

export const PATCH = route<{ id: string }>(async ({ db }, request, { id }) =>
  changeMessage(db, id, messageActionSchema.parse(await request.json())));
