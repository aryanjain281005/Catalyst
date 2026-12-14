import { route } from "@/lib/api";
import { createSegment, segmentSchema } from "@/lib/services/settings";

export const POST = route(async ({ db }, request) => createSegment(db, segmentSchema.parse(await request.json())));
