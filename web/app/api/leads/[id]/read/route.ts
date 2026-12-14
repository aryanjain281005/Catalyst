import { route } from "@/lib/api";
import { readLead } from "@/lib/services/extraction";

export const maxDuration = 60;

/** Reads this lead's new messages now, instead of waiting for the background job. */
export const POST = route<{ id: string }>(({ db, business }, _request, { id }) => readLead(db, business, id), { ai: true });
