"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useAction } from "@/components/app/use-action";
import { RecordedTag } from "@/components/app/recorded";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import type { Insight } from "@/lib/data/types";

const GO: Record<Insight["narrative"]["points"][number]["go_to"], string> = {
  leads: "Open leads", followups: "Open follow-ups", campaigns: "Open campaigns", content: "Open content", calendar: "Open calendar",
};

const art = <span className="halftone absolute right-0 bottom-0 aspect-square h-[110%] text-overprint-light/45" aria-hidden />;

export function Insights({ insight, written, reads = "the numbers on this page" }: { insight: Insight | null; written: string | null; reads?: string }) {
  const [pending, run] = useAction();
  const write = (
    <Button className={insight ? "bg-white/12 text-white hover:bg-white/25" : "bg-yellow text-key hover:bg-white"} size="lg" disabled={pending} onClick={() => run(async () => {
      await api("/api/insights/generate", "POST");
      return "This week's summary is ready";
    })}><Sparkles /> {pending ? "Reading your numbers…" : insight ? "Write again" : "Write this week's summary"}</Button>
  );
  if (!insight) {
    return (
      <section aria-labelledby="insights" className="relative grid gap-8 overflow-hidden rounded-lg bg-overprint p-6 text-white sm:p-10 lg:grid-cols-[1fr_auto] lg:items-end">
        {art}
        <div className="relative"><h2 id="insights" className="text-[clamp(2.5rem,1.8rem+2.6vw,4.5rem)] leading-[0.92]">What matters this week?</h2><p className="mt-4 max-w-md text-lg">AI reads {reads} and picks three things worth acting on.</p></div>
        <div className="relative">{write}</div>
      </section>
    );
  }
  const { narrative, metrics } = insight;
  return (
    <section aria-labelledby="insights" className="relative overflow-hidden rounded-lg bg-overprint p-6 text-white sm:p-10">
      {art}
      <div className="relative flex flex-wrap items-start justify-between gap-6 lg:flex-nowrap [&>:last-child]:shrink-0">
        <h2 id="insights" className="max-w-4xl text-[clamp(2.25rem,1.6rem+2.2vw,3.75rem)] leading-[0.95]">{narrative.headline}</h2>
        {write}
      </div>
      <ul className="relative mt-10 grid grid-cols-1 gap-8 lg:grid-cols-3">
        {narrative.points.map((p) => (
          <li key={p.fact} className="flex flex-col">
            <p className="text-lg leading-snug font-semibold">{p.action}</p>
            <p className="mt-2 text-white/85">{p.insight}</p>
            <details className="mt-3 text-sm text-white/85"><summary className="w-fit">Based on</summary><p className="mt-1">{metrics.facts.find((f) => f.id === p.fact)?.fact}</p></details>
            <Link href={`/${p.go_to}`} className="mt-auto w-fit pt-4 font-semibold text-yellow underline underline-offset-4 hover:text-white">{GO[p.go_to]}</Link>
          </li>
        ))}
      </ul>
      <p className="relative mt-8 flex flex-wrap items-center gap-2 text-sm text-white/85">{insight.recorded && <RecordedTag />} Written by AI {insight.recorded ? "in an earlier run on the same numbers" : written}. Code checked every number against your records.</p>
    </section>
  );
}
