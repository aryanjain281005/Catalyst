import { route } from "@/lib/api";
import { changeAnswer, changeAnswerSchema } from "@/lib/services/business-facts";

/** Edits an answer, stops using it, or uses it again. */
export const PATCH = route<{ id: string }>(async ({ db, business }, request, { id }) => changeAnswer(db, business, id, changeAnswerSchema.parse(await request.json())));
