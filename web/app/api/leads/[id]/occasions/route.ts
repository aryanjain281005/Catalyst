import { route } from "@/lib/api";
import { addOccasion, occasionSchema } from "@/lib/services/after-sale";

/** A birthday, anniversary or other day to remember for this customer. */
export const POST = route<{ id: string }>(async ({ db }, request, { id }) => addOccasion(db, id, occasionSchema.parse(await request.json())));
