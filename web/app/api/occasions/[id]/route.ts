import { route } from "@/lib/api";
import { removeOccasion } from "@/lib/services/after-sale";

export const DELETE = route<{ id: string }>(async ({ db }, _request, { id }) => removeOccasion(db, id));
