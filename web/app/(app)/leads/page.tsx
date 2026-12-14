import type { Metadata } from "next";
import { LeadsView } from "@/components/leads/leads-view";
import { requireContext } from "@/lib/context";
import { campaignChoices } from "@/lib/services/campaigns";
import { listLeads } from "@/lib/services/leads";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const { db } = await requireContext();
  const params = await searchParams;
  const text = (key: string, fallback = "") => (typeof params[key] === "string" ? params[key] : fallback);
  const [leads, campaigns] = await Promise.all([listLeads(db), campaignChoices(db)]);
  return (
    <LeadsView
      leads={leads}
      campaigns={campaigns}
      filters={{ view: text("view") === "board" ? "board" : "table", q: text("q"), status: text("status", "open"), source: text("source"), band: text("band") }}
    />
  );
}
