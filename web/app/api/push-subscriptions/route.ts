import { z } from "zod";
import { route } from "@/lib/api";
import { Refused } from "@/lib/errors";
import { pushReady, removePushSubscription, savePushSubscription, subscriptionSchema } from "@/lib/push";

/** This browser wants the morning reminder. */
export const POST = route(async ({ db }, request) => {
  if (!pushReady()) throw new Refused("Morning reminders aren't set up on this site.");
  return savePushSubscription(db, subscriptionSchema.parse(await request.json()));
});

/** This browser doesn't any more. */
export const DELETE = route(async ({ db }, request) => removePushSubscription(db, z.object({ endpoint: z.string().max(1000) }).parse(await request.json()).endpoint));
