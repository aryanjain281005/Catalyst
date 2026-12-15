import { route } from "@/lib/api";
import { askReview } from "@/lib/services/after-sale";

/** The owner asked for a review some other way, such as in person. */
export const POST = route<{ id: string }>(async ({ db }, _request, { id }) => {
  const order = await db.get("orders", id);
  return order && askReview(db, order);
});
