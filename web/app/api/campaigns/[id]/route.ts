import { route } from "@/lib/api";
import { campaignActionSchema, launchCampaign } from "@/lib/services/campaigns";

export const PATCH = route<{ id: string }>(async ({ db }, request, { id }) => {
  campaignActionSchema.parse(await request.json());
  return launchCampaign(db, id);
});
