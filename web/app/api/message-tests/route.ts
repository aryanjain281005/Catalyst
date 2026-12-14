import { route } from "@/lib/api";
import { createTest, testSchema } from "@/lib/services/message-tests";

export const POST = route(async ({ db }, request) => createTest(db, testSchema.parse(await request.json())));
