import { route } from "@/lib/api";
import { logResults, resultsSchema } from "@/lib/services/campaigns";

export const POST = route<{ id: string }>(async ({ db }, request, { id }) => logResults(db, id, resultsSchema.parse(await request.json())));
