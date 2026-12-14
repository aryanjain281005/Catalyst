import { route } from "@/lib/api";

/** Takes the file's messages out again, and leads it added that have nothing else. */
export const DELETE = route<{ id: string }>(({ db }, _request, { id }) => db.removeChatImport(id));
