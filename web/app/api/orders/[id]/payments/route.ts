import { route } from "@/lib/api";
import { paymentSchema, recordPayment } from "@/lib/services/quotes";

/** The owner got money: the advance by UPI, or the rest on delivery. */
export const POST = route<{ id: string }>(async ({ db }, request, { id }) => recordPayment(db, id, paymentSchema.parse(await request.json())));
