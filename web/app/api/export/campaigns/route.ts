import { route } from "@/lib/api";
import { csvFile, exportCampaigns } from "@/lib/services/exports";

export const GET = route(async ({ db }) => csvFile("campaign-results", await exportCampaigns(db)));
