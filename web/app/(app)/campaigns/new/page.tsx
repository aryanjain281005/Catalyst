import type { Metadata } from "next";
import Link from "next/link";
import { NewCampaign } from "@/components/campaigns/new-campaign";
import { requireContext } from "@/lib/context";
import { listSegments } from "@/lib/services/campaigns";

export const metadata: Metadata = { title: "New campaign" };

export default async function NewCampaignPage({ searchParams }: PageProps<"/campaigns/new">) {
  const { db, business } = await requireContext();
  const { segment, goal } = await searchParams;
  const segments = await listSegments(db);
  return (
    <div className="grid grid-cols-1 gap-8">
      <header><Link href="/campaigns" className="text-sm font-semibold text-primary underline-offset-4 hover:underline">All campaigns</Link><h1 className="mt-3">New campaign</h1></header>
      <NewCampaign segments={segments.map(({ id, name, count }) => ({ id, name, count }))}
        start={{ segment: typeof segment === "string" && segments.some((s) => s.id === segment) ? segment : null, goal: typeof goal === "string" ? goal.slice(0, 300) : "" }} products={business.products.map((p) => p.name)} />
    </div>
  );
}
