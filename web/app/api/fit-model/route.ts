import { route } from "@/lib/api";
import { retrain } from "@/lib/services/fit-model";

/** Learns from the business's own won and lost leads. */
export const POST = route(({ db, business }) => retrain(db, business));
