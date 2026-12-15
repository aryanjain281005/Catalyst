import { route } from "@/lib/api";
import { isDemoMode } from "@/lib/env";
import { Refused } from "@/lib/errors";
import { playSample } from "@/lib/services/whatsapp-demo";
import { SAMPLE_NUMBER_ID } from "@/lib/services/whatsapp-webhook";

/** Keyless demo only: plays the recorded webhook through the same reading and saving as a real one. */
export const POST = route(async ({ db, business }) => {
  if (!isDemoMode()) throw new Refused("The sample message plays in the keyless demo only.");
  return playSample(new Date(), async (id) => (id === SAMPLE_NUMBER_ID ? { db, business } : null));
});
