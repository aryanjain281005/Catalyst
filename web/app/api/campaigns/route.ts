import { route } from "@/lib/api";
import { listCampaigns } from "@/lib/services/campaigns";

export const GET = route(async ({ db }) => (await listCampaigns(db)).campaigns);
