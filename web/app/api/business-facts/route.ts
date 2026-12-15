import { route } from "@/lib/api";
import { answerSchema, saveAnswer } from "@/lib/services/business-facts";

/** Saves what the owner tells customers. The same question in other words replaces the old answer. */
export const POST = route(async ({ db, business }, request) => saveAnswer(db, business, answerSchema.parse(await request.json())));
