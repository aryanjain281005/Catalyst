"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useAction } from "@/components/app/use-action";
import { RecordedTag, useRecorded } from "@/components/app/recorded";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import type { Insight } from "@/lib/data/types";

const GO: Record<Insight["narrative"]["points"][number]["go_to"], string> = {
  leads: "Open leads", followups: "Open follow-ups", campaigns: "Open campaigns", content: "Open content", calendar: "Open calendar",
};

export function Insights({ insight, written }: { insight: Insight | null; written: string | null }) {
  const [pending, run] = useAction();
  const recorded = useRecorded();
  const write = (
    <Button variant={insight ? "secondary" : "default"} disabled={pending} onClick={() => run(async () => {
      await api("/api/insights/generate", "POST");
      return "This week's summary is ready";
    })}><Sparkles /> {pending ? "Reading your numbers…" : insight ? "Write again" : "Write this week's summary"}</Button>
  );
  if (!insight) {
    return (
      <section aria-labelledby="insights" className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-accent p-6 text-accent-foreground">
        <div><h2 id="insights" className="text-xl">What matters this week?</h2><p className="mt-1 text-sm">AI reads the numbers on this page and picks three things worth acting on.</p></div>
        {write}
      </section>
    );
  }
  const { narrative, metrics } = insight;
  return (
    <section aria-labelledby="insights" className="rounded-lg bg-accent p-6 text-accent-foreground">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h2 id="insights" className="max-w-2xl text-2xl">{narrative.headline}</h2>
        {write}
      </div>
      <ul className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {narrative.points.map((p) => (
          <li key={p.fact} className="flex flex-col border-t-2 border-overprint-light pt-3 text-sm text-foreground">
            <p>{p.insight}</p>
            <p className="mt-2 font-semibold">{p.action}</p>
            <details className="mt-2 text-muted-foreground"><summary className="cursor-pointer">Based on</summary><p className="mt-1">{metrics.facts.find((f) => f.id === p.fact)?.fact}</p></details>
            <Link href={`/${p.go_to}`} className="mt-auto pt-3 font-medium text-primary underline-offset-4 hover:underline">{GO[p.go_to]}</Link>
          </li>
        ))}
      </ul>
      <p className="mt-5 flex flex-wrap items-center gap-2 text-xs"><RecordedTag /> Written by AI {recorded ? "in an earlier run on the same numbers" : written}. Code checked every number against your records.</p>
    </section>
  );
}
