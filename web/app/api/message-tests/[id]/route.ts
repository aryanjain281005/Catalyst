import { route } from "@/lib/api";
import { deleteTest, endTest, testActionSchema } from "@/lib/services/message-tests";

type Params = { id: string };

export const PATCH = route<Params>(async ({ db }, request, { id }) => endTest(db, id, testActionSchema.parse(await request.json())));
export const DELETE = route<Params>(({ db }, _, { id }) => deleteTest(db, id));
