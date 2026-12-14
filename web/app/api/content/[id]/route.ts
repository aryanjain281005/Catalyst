import { route } from "@/lib/api";
import { changeContent, contentActionSchema } from "@/lib/services/content";

export const PATCH = route<{ id: string }>(async ({ db }, request, { id }) => changeContent(db, id, contentActionSchema.parse(await request.json())));
