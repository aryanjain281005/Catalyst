import type { Metadata } from "next";
import Link from "next/link";
import { DownloadCsv } from "@/components/app/download-csv";
import { Poster } from "@/components/app/poster";
import { buttonVariants } from "@/components/ui/button";
import { requireContext } from "@/lib/context";
import { day, money } from "@/lib/format";
import { listCampaigns } from "@/lib/services/campaigns";

export const metadata: Metadata = { title: "Campaigns" };

const STATUS = { draft: "Draft", active: "Running", completed: "Finished" };

export default async function CampaignsPage() {
  const { db } = await requireContext();
  const { campaigns, unfinished } = await listCampaigns(db);
  return (
    <div className="grid grid-cols-1 gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>Campaigns</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">Pick a group of leads and a goal. Five AI agents plan, research, write, review and brief the posters for you.</p>
          {campaigns.length > 0 && <p className="mt-2"><DownloadCsv href="/api/export/campaigns">Download results as CSV</DownloadCsv></p>}
        </div>
        <Link href="/campaigns/new" className={buttonVariants({ size: "lg" })}>New campaign</Link>
      </header>
      {unfinished.length > 0 && (
        <div className="rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">
          {unfinished.map((r) => <p key={r.id}>Not finished yet: <Link href={`/campaigns/runs/${r.id}`} className="font-medium underline underline-offset-4">{r.input.goal}</Link></p>)}
        </div>
      )}
      {campaigns.length === 0 && <p className="py-8 text-muted-foreground">No campaigns yet. Your first one takes about a minute to build.</p>}
      <ul className="grid grid-cols-1 gap-x-6 gap-y-10 md:grid-cols-2 xl:grid-cols-3">
        {campaigns.map((c, i) => {
          const r = c.results;
          const figures = [["Spent", money(r.spend)], ["Leads", r.leads], ["Orders", r.orders], ["Revenue", money(r.revenue)]];
          return (
            <li key={c.id} className="group relative">
              <Poster seed={campaigns.length - 1 - i} className="flex min-h-80 flex-col justify-between rounded-lg p-5 transition-transform duration-300 ease-(--ease) group-hover:-translate-y-1 sm:p-6">
                <h2 className="text-[clamp(2.75rem,2rem+2vw,4rem)] leading-[0.88]"><Link href={`/campaigns/${c.id}`} className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring">{c.name}</Link></h2>
                <p className="mt-10 flex items-end justify-between gap-4">
                  <span className="rounded-sm bg-white px-2 py-1 text-sm font-bold text-key">{STATUS[c.status]}</span>
                  {c.status !== "draft" && <span className="rounded-sm bg-key px-2.5 py-1.5 text-white"><span className="figure text-3xl">{r.roi === null ? "No return yet" : `${r.roi >= 0 ? "+" : "−"}${Math.abs(Math.round(r.roi * 100))}%`}</span>{r.roi !== null && <span className="ml-1.5 text-sm">return</span>}</span>}
                </p>
              </Poster>
              <p className="mt-4">{c.goal}</p>
              {c.starts_on && c.ends_on && <p className="text-sm text-muted-foreground">{day(c.starts_on)} to {day(c.ends_on)}</p>}
              {c.status !== "draft" && <dl className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-2 border-t pt-3">{figures.map(([name, value]) => <div key={name}><dt className="text-sm text-muted-foreground">{name}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}</dl>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
