import { route } from "@/lib/api";
import { actionUpdate, updateAction } from "@/lib/services/actions";

/** Done, snoozed or back on the list. */
export const PATCH = route<{ id: string }>(async ({ db }, request, { id }) => updateAction(db, id, actionUpdate.parse(await request.json())));
