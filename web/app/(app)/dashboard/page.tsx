import type { Metadata } from "next";
import Link from "next/link";
import { CampaignReturns, Funnel, Scores, Sources } from "@/components/dashboard/charts";
import { Insights } from "@/components/dashboard/insights";
import { TrendChart } from "@/components/dashboard/trend-chart";
import { BandTag, ScoreBars } from "@/components/leads/score";
import { requireContext } from "@/lib/context";
import { ago, label, money, when } from "@/lib/format";
import { currentInsight, getAnalytics } from "@/lib/services/analytics";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { db, business } = await requireContext();
  const [data, insight] = await Promise.all([getAnalytics(db), currentInsight(db)]);

  if (data.total === 0) {
    return (
      <div className="max-w-lg py-16">
        <h1 className="text-4xl">{business.name} is set up</h1>
        <p className="mt-3 text-muted-foreground">There are no leads yet. Once leads arrive, this page shows where each one stands and what they&rsquo;re worth.</p>
      </div>
    );
  }

  const { week, followups } = data;
  const figures: [string, string | number, string | number][] = [
    ["New leads", week.leads.now, week.leads.before], ["Replies", week.replies.now, week.replies.before],
    ["Orders", week.orders.now, week.orders.before], ["Revenue", money(week.revenue.now), money(week.revenue.before)],
  ];
  const waiting = [
    [followups.toApprove, "follow-up drafts to approve", "/followups"], [data.postsToApprove, "post drafts to approve", "/content"],
    [followups.quiet, "leads gone quiet", "/followups"],
  ].filter(([n]) => n) as [number, string, string][];

  return (
    <div className="grid grid-cols-1 gap-10">
      <header>
        <h1 className="text-4xl">{money(data.openValue)} is still in play</h1>
        <p className="mt-2 text-muted-foreground">{data.openCount} open leads. {data.won} of {data.closed} closed leads became orders, worth {money(data.revenue)}.</p>
      </header>

      <section aria-labelledby="week">
        <h2 id="week" className="text-xl">The last 7 days</h2>
        <dl className="mt-3 grid grid-cols-2 gap-6 border-y py-5 lg:grid-cols-4">
          {figures.map(([name, now, before]) => (
            <div key={name}><dt className="text-sm text-muted-foreground">{name}</dt><dd><span className="block text-3xl font-semibold">{now}</span><span className="text-sm text-muted-foreground">{before} the week before</span></dd></div>
          ))}
        </dl>
        {waiting.length > 0 && <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">Waiting for you: {waiting.map(([n, text, href]) => <Link key={text} href={href} className="font-medium text-primary underline-offset-4 hover:underline">{n} {text}</Link>)}</p>}
      </section>

      <Insights insight={insight} written={insight && ago(insight.created_at)} />

      {data.first.length > 0 && (
        <section aria-labelledby="first">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="first" className="text-xl">Call these first</h2>
            <Link href="/leads" className="text-sm font-medium text-primary underline-offset-4 hover:underline">See all leads</Link>
          </div>
          <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {data.first.map((l) => (
              <li key={l.id} className="relative rounded-lg border bg-card p-4 hover:border-ring">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/leads/${l.id}`} className="block truncate text-sm font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring">{l.name}</Link>
                    <p className="truncate text-sm text-muted-foreground">{l.interest}</p>
                  </div>
                  <span className="text-2xl leading-none font-semibold tabular-nums">{l.priority}</span>
                </div>
                <div className="my-3"><ScoreBars fit={l.fit} engagement={l.engagement} /></div>
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><BandTag band={l.band} /><span className="text-right">{l.last_contacted_at ? `Contacted ${ago(l.last_contacted_at)}` : "Never contacted"}</span></div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <TrendChart daily={data.daily} />
        <Funnel funnel={data.funnel} lost={data.lost} />
        <Sources sources={data.sources} />
        <Scores priorities={data.priorities} bands={data.bands} openCount={data.openCount} />
        <CampaignReturns campaigns={data.campaigns} />
        <section aria-labelledby="activity" className="rounded-lg border bg-card p-6">
          <h2 id="activity" className="text-xl">Latest activity</h2>
          <ul className="mt-2 divide-y">
            {data.recent.map((a) => (
              <li key={a.id} className="flex items-baseline justify-between gap-4 py-3 text-sm">
                <p className="min-w-0"><span className="font-medium">{a.leadName}</span> <span className="text-muted-foreground">{a.body}</span></p>
                <time dateTime={a.occurred_at} className="shrink-0 text-muted-foreground">{ago(a.occurred_at)}</time>
              </li>
            ))}
          </ul>
        </section>
          <section aria-labelledby="posts" className="rounded-lg border bg-card p-6 xl:col-span-2">
            <h2 id="posts" className="text-xl">Next posts</h2>
            {data.upcoming.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Nothing is scheduled.</p>
            ) : (
              <ul className="mt-2 divide-y">
                {data.upcoming.map((p) => (
                  <li key={p.id} className="py-3 text-sm">
                    <p className="truncate font-medium">{p.caption}</p>
                    <p className="text-muted-foreground">{label(p.platform)}, {when(p.scheduled_at!)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
      </div>
    </div>
  );
}
