import { route } from "@/lib/api";
import { approveSequence, sequenceActionSchema, stopSequence } from "@/lib/services/followups";

export const PATCH = route<{ id: string }>(async ({ db }, request, { id }) => {
  const { action } = sequenceActionSchema.parse(await request.json());
  return action === "approve" ? approveSequence(db, id) : stopSequence(db, id);
});
