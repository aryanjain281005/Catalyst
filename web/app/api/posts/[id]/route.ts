import { route } from "@/lib/api";
import { changePost, postActionSchema } from "@/lib/services/posts";

export const PATCH = route<{ id: string }>(async ({ db }, request, { id }) => changePost(db, id, postActionSchema.parse(await request.json())));
