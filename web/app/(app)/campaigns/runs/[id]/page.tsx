import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RunProgress } from "@/components/campaigns/run-view";
import { requireContext } from "@/lib/context";
import { label, money } from "@/lib/format";
import { getRun } from "@/lib/services/campaigns";

export const metadata: Metadata = { title: "Building a campaign" };

export default async function RunPage({ params }: PageProps<"/campaigns/runs/[id]">) {
  const { db } = await requireContext();
  const view = await getRun(db, (await params).id);
  if (!view) notFound();
  const { run, segment, steps } = view;
  return (
    <div className="grid grid-cols-1 gap-8">
      <header>
        <Link href="/campaigns" className="text-sm font-semibold text-primary underline-offset-4 hover:underline">All campaigns</Link>
        <h1 className="mt-3">{run.current_step === "done" ? "Campaign built" : "Building your campaign"}</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">{run.input.goal}. For {segment?.name ?? "a deleted segment"}, {run.input.days} days on {run.input.platforms.map(label).join(", ")}, with {money(run.input.budget)}.</p>
      </header>
      <RunProgress run={run} steps={steps.map(({ id, agent, provider, model, latency_ms, attempts, output }) => ({ id, agent, provider, model, latency_ms, attempts, output }))} />
    </div>
  );
}
