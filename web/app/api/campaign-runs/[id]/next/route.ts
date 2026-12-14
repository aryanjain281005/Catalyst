import { route } from "@/lib/api";
import { nextStep } from "@/lib/services/campaigns";

export const maxDuration = 60;

/** Runs one agent. The page calls this until the run is done. */
export const POST = route<{ id: string }>(({ db, business }, _, { id }) => nextStep(db, business, id), { ai: true });
