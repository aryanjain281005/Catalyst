import { route } from "@/lib/api";
import { chatSchema, readChat } from "@/lib/services/chat-intake";

export const maxDuration = 60;

/** Reads a pasted conversation into a lead form. Saves nothing: the owner checks it first. */
export const POST = route(async ({ db, business }, request) => readChat(db, business, chatSchema.parse(await request.json())), { ai: true });
