import { route } from "@/lib/api";
import { deleteSegment, editSegment, segmentSchema } from "@/lib/services/settings";

type Params = { id: string };

export const PATCH = route<Params>(async ({ db }, request, { id }) => editSegment(db, id, segmentSchema.parse(await request.json())));
export const DELETE = route<Params>(({ db }, _, { id }) => deleteSegment(db, id));
