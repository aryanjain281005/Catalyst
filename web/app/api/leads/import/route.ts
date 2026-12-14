import { z } from "zod";
import { route } from "@/lib/api";
import { importLeads, MAX_IMPORT } from "@/lib/services/leads";

export const maxDuration = 60;

const body = z.object({
  rows: z.array(z.unknown()).min(1, "The file has no rows").max(MAX_IMPORT, `Import up to ${MAX_IMPORT.toLocaleString("en-IN")} leads at a time`),
});

export const POST = route(async ({ db }, request) => importLeads(db, body.parse(await request.json()).rows));
