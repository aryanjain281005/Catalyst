import { route } from "@/lib/api";
import { writeInsight } from "@/lib/services/analytics";

export const maxDuration = 60;

export const POST = route(({ db, business }) => writeInsight(db, business), { ai: true });
