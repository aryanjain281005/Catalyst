import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { requireContext } from "@/lib/context";
import { day, money } from "@/lib/format";
import { listCampaigns } from "@/lib/services/campaigns";

export const metadata: Metadata = { title: "Campaigns" };

const STATUS = { draft: { name: "Draft", tone: "bg-yellow/35" }, active: { name: "Running", tone: "bg-accent text-accent-foreground" }, completed: { name: "Finished", tone: "bg-secondary" } };

export default async function CampaignsPage() {
  const { db } = await requireContext();
  const { campaigns, unfinished } = await listCampaigns(db);
  return (
    <div className="grid grid-cols-1 gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl">Campaigns</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">Pick a group of leads and a goal. Four AI agents plan, research, write and review the campaign for you.</p>
        </div>
        <Link href="/campaigns/new" className={buttonVariants({ size: "lg" })}>New campaign</Link>
      </header>
      {unfinished.length > 0 && (
        <div className="rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">
          {unfinished.map((r) => <p key={r.id}>Not finished yet: <Link href={`/campaigns/runs/${r.id}`} className="font-medium underline underline-offset-4">{r.input.goal}</Link></p>)}
        </div>
      )}
      {campaigns.length === 0 && <p className="py-8 text-muted-foreground">No campaigns yet. Your first one takes about a minute to build.</p>}
      <ul className="grid gap-4">
        {campaigns.map((c) => {
          const r = c.results;
          const figures = [["Spent", money(r.spend)], ["Leads", r.leads], ["Orders", r.orders], ["Revenue", money(r.revenue)], ["Return", r.roi === null ? "None yet" : `${r.roi >= 0 ? "+" : "−"}${Math.abs(Math.round(r.roi * 100))}%`]];
          return (
            <li key={c.id} className="relative grid gap-5 rounded-lg border bg-card p-5 hover:border-ring lg:grid-cols-[1fr_auto] lg:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-xl"><Link href={`/campaigns/${c.id}`} className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring">{c.name}</Link></h2>
                  <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${STATUS[c.status].tone}`}>{STATUS[c.status].name}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{c.goal}{c.starts_on && c.ends_on && `, ${day(c.starts_on)} to ${day(c.ends_on)}`}</p>
              </div>
              {c.status !== "draft" && <dl className="grid grid-cols-3 gap-x-6 gap-y-3 sm:grid-cols-5">{figures.map(([name, value]) => <div key={name}><dt className="text-xs text-muted-foreground">{name}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}</dl>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
