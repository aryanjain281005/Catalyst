import { route } from "@/lib/api";
import { csvFile, exportLeads } from "@/lib/services/exports";
import { filtersSchema } from "@/lib/services/lead-list";

/** Takes the same address as the leads page, so the file holds what the filters show. */
export const GET = route(async ({ db }, request) =>
  csvFile("leads", await exportLeads(db, filtersSchema.parse(Object.fromEntries(new URL(request.url).searchParams)))));
