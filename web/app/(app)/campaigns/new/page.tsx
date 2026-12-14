import type { Metadata } from "next";
import Link from "next/link";
import { NewCampaign } from "@/components/campaigns/new-campaign";
import { requireContext } from "@/lib/context";
import { listSegments } from "@/lib/services/campaigns";

export const metadata: Metadata = { title: "New campaign" };

export default async function NewCampaignPage() {
  const { db, business } = await requireContext();
  const segments = await listSegments(db);
  return (
    <div className="grid grid-cols-1 gap-8">
      <header><Link href="/campaigns" className="text-sm text-muted-foreground underline-offset-4 hover:underline">All campaigns</Link><h1 className="mt-2 text-4xl">New campaign</h1></header>
      <NewCampaign segments={segments.map(({ id, name, count }) => ({ id, name, count }))} products={business.products.map((p) => p.name)} />
    </div>
  );
}
