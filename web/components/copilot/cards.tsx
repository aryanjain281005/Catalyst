"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/app/use-action";
import { SequenceCard } from "@/components/followups/sequence-card";
import { BandTag } from "@/components/leads/score";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client-api";
import type { Card } from "@/lib/copilot/tools";
import type { CampaignRun } from "@/lib/data/types";
import { ago, label, money } from "@/lib/format";

export function ToolCard({ card }: { card: Card }) {
  if (card.type === "leads") return <Leads card={card} />;
  if (card.type === "numbers") return <Numbers card={card} />;
  if (card.type === "campaign") return <CampaignPlan card={card} />;
  if (card.sequences.length === 0) return <p className="text-sm text-muted-foreground">These drafts were replaced or deleted.</p>;
  return <div className="grid gap-3">{card.sequences.map((s) => <SequenceCard key={s.id} sequence={s} />)}</div>;
}

function Leads({ card }: { card: Extract<Card, { type: "leads" }> }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <ul className="divide-y">
        {card.leads.map((l) => (
          <li key={l.id} className="relative flex items-center gap-4 px-4 py-3 text-sm hover:bg-muted/60">
            <div className="min-w-0 flex-1">
              <Link href={`/leads/${l.id}`} className="font-semibold outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{l.name}</Link>
              <p className="truncate text-muted-foreground">{l.interest ? `${l.interest}, ` : ""}{money(l.est_value)}, {l.last_contacted_at ? `contacted ${ago(l.last_contacted_at)}` : "never contacted"}</p>
            </div>
            <span className="hidden text-muted-foreground sm:block">{label(l.status)}</span>
            <BandTag band={l.band} />
            <span className="w-7 text-right text-lg font-semibold tabular-nums" title="Priority out of 100">{l.priority ?? "–"}</span>
          </li>
        ))}
      </ul>
      {card.total > card.leads.length && <p className="border-t px-4 py-2 text-sm text-muted-foreground">Showing {card.leads.length} of {card.total}. <Link href="/leads" className="font-medium text-primary underline-offset-4 hover:underline">See all leads</Link></p>}
    </div>
  );
}

function Numbers({ card }: { card: Extract<Card, { type: "numbers" }> }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3 text-sm">
      <div className="flex items-baseline justify-between gap-3"><h3 className="text-base">{card.title}</h3><Link href={card.href} className="font-medium text-primary underline-offset-4 hover:underline">Open</Link></div>
      <table className="mt-1 w-full tabular-nums">
        <tbody className="divide-y">{card.rows.map((r) => <tr key={r.name}><th scope="row" className="py-2 text-left font-normal">{r.name}<span className="block text-muted-foreground">{r.note}</span></th><td className="py-2 pl-3 text-right text-base font-semibold whitespace-nowrap">{r.value}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function CampaignPlan({ card }: { card: Extract<Card, { type: "campaign" }> }) {
  const { proposal } = card;
  const router = useRouter();
  const [budget, setBudget] = useState(String(proposal.budget));
  const [days, setDays] = useState(String(proposal.days));
  const [pending, run] = useAction();
  return (
    <div className="rounded-lg border bg-card p-5">
      <h3 className="text-lg">{proposal.goal}</h3>
      <p className="mt-1 text-sm text-muted-foreground">For {card.group} ({card.count} {card.count === 1 ? "lead" : "leads"}) on {proposal.platforms.map(label).join(", ")}</p>
      {card.run_id ? (
        <Link href={`/campaigns/runs/${card.run_id}`} className={`mt-4 ${buttonVariants({ variant: "outline" })}`}>See this campaign being built</Link>
      ) : (
        <form className="mt-4 flex flex-wrap items-end gap-4" onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const started = await api<CampaignRun>("/api/campaign-runs", "POST", { ...proposal, budget, days });
            router.push(`/campaigns/runs/${started.id}`);
            return "The agents are on it";
          });
        }}>
          <div className="grid gap-2"><Label htmlFor="plan-budget">Budget in ₹</Label><Input id="plan-budget" type="number" min={0} step={100} value={budget} onChange={(e) => setBudget(e.target.value)} required className="w-32" /></div>
          <div className="grid gap-2"><Label htmlFor="plan-days">Days</Label><Input id="plan-days" type="number" min={3} max={60} value={days} onChange={(e) => setDays(e.target.value)} required className="w-20" /></div>
          <Button type="submit" disabled={pending}>{pending ? "Starting…" : "Build campaign"}</Button>
        </form>
      )}
    </div>
  );
}
