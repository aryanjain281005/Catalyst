import { route } from "@/lib/api";
import { explainLead } from "@/lib/services/leads";

export const maxDuration = 60;

export const POST = route<{ id: string }>(({ db, business }, _, { id }) => explainLead(db, business, id), { ai: true });
