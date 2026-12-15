import { route } from "@/lib/api";
import { markReviewed } from "@/lib/services/after-sale";

/** The owner says the customer left the review. */
export const PATCH = route<{ id: string }>(async ({ db }, _request, { id }) => markReviewed(db, id));
