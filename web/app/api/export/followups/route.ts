import { route } from "@/lib/api";
import { csvFile, exportFollowups } from "@/lib/services/exports";

export const GET = route(async ({ db }) => csvFile("follow-ups", await exportFollowups(db)));
