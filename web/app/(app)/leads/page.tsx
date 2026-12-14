import type { Metadata } from "next";
import { LeadsView } from "@/components/leads/leads-view";
import { requireContext } from "@/lib/context";
import { campaignChoices } from "@/lib/services/campaigns";
import { filtersSchema, leadPage } from "@/lib/services/lead-list";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const { db } = await requireContext();
  const filters = filtersSchema.parse(await searchParams);
  const [data, campaigns] = await Promise.all([leadPage(db, filters), campaignChoices(db)]);
  return <LeadsView data={data} campaigns={campaigns} filters={filters} />;
}
