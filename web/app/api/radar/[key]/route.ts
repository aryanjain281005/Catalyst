import { route } from "@/lib/api";
import { planFromRadar } from "@/lib/services/radar";

/** "Plan a campaign" on a radar card: the group of last year's buyers, and a goal to start from. */
export const POST = route<{ key: string }>(async ({ db }, _request, { key }) => planFromRadar(db, key));
