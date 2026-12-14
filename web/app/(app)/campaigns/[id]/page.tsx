import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { FormLink } from "@/components/app/form-link";
import { LaunchButton } from "@/components/campaigns/launch-button";
import { LogResults } from "@/components/campaigns/log-results";
import { ContentCard } from "@/components/content/content-card";
import { requireContext } from "@/lib/context";
import { ago, day, label, money } from "@/lib/format";
import { formsOpen } from "@/lib/public-shop";
import { getCampaign } from "@/lib/services/campaigns";
import { siteUrl } from "@/lib/site";
import { indiaDay } from "@/lib/time";

export const metadata: Metadata = { title: "Campaign" };

export default async function CampaignPage({ params }: PageProps<"/campaigns/[id]">) {
  const { db, business } = await requireContext();
  const view = await getCampaign(db, (await params).id);
  if (!view) notFound();
  const { campaign: c, brief, segment, results: r, items, posts, days, leads } = view;
  const formUrl = `${await siteUrl()}/f/${business.public_slug}?c=${c.code}`;
  const draft = c.status === "draft";
  const figures = [
    ["Spent", money(r.spend)], ["Impressions", r.impressions.toLocaleString("en-IN")], ["Clicks", r.clicks.toLocaleString("en-IN")],
    ["Leads", r.leads], ["Orders", r.orders], ["Revenue", money(r.revenue)],
  ];
  return (
    <div className="grid grid-cols-1 gap-14">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/campaigns" className="text-sm font-semibold text-primary underline-offset-4 hover:underline">All campaigns</Link>
          <h1 className="mt-3">{c.name}</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">{c.goal}. {segment && `For ${segment.name}, `}{c.starts_on && c.ends_on && `${day(c.starts_on)} to ${day(c.ends_on)}, `}{money(c.budget)} budget.</p>
        </div>
        {draft && <LaunchButton id={c.id} posts={posts.filter((p) => p.status === "draft").length} />}
      </header>

      {!draft && (
        <section aria-labelledby="results">
          <h2 id="results" className="text-4xl">{r.roi === null ? "Results" : `${money(r.revenue - r.spend)} ${r.revenue >= r.spend ? "more than" : "short of"} what it cost`}</h2>
          {r.impressions === 0 && r.leads === 0 ? <p className="mt-2 text-sm text-muted-foreground">No results yet. Share the form link and log your numbers below.</p> : (
            <dl className="mt-6 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-6">{figures.map(([name, value]) => <div key={name}><dt className="text-sm text-muted-foreground">{name}</dt><dd className="figure mt-1 text-5xl">{value}</dd></div>)}</dl>
          )}
        </section>
      )}

      {!draft && (
        <section aria-labelledby="capture" className="grid grid-cols-1 gap-12 lg:grid-cols-2">
          <AutoRefresh />
          <div>
            <h2 id="capture">Bring leads in</h2>
            <p className="mt-2 max-w-prose text-muted-foreground">Put this in your Instagram bio, or print the code on a poster. Everyone who fills in the form is scored and counted here.</p>
            <FormLink url={formUrl} name={c.code.toLowerCase()} open={formsOpen()} />
          </div>
          <div>
            <h2>{leads.length === 0 ? "No leads yet" : `${leads.length} lead${leads.length === 1 ? "" : "s"} so far`}</h2>
            {leads.length === 0 ? <p className="mt-2 text-muted-foreground">New enquiries show up here within a minute.</p> : (
              <ul className="mt-3 divide-y">
                {leads.slice(0, 5).map((l) => (
                  <li key={l.id} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
                    <span className="min-w-0 truncate"><Link href={`/leads/${l.id}`} className="font-semibold underline-offset-4 hover:underline">{l.name}</Link> <span className="text-muted-foreground">{l.interest}</span></span>
                    <span className="shrink-0 text-muted-foreground">{label(l.status)}, {ago(l.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {!draft && (
        <section aria-labelledby="log">
          <h2 id="log">Log a day&rsquo;s results</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">Copy these from your ad account. Leads, orders and revenue are counted for you. Saving the same day again replaces it.{days[0] && ` Last saved day: ${day(days[0].day)}.`}</p>
          <LogResults id={c.id} today={indiaDay(new Date())} />
        </section>
      )}

      {brief.key_message && (
        <section aria-labelledby="brief" className="grid grid-cols-1 gap-8 rounded-lg bg-overprint p-6 text-white sm:p-10 lg:grid-cols-2 lg:gap-12">
          <div>
            <h2 id="brief" className="text-[clamp(2.25rem,1.6rem+2.2vw,3.75rem)] leading-[0.95]">{brief.key_message}</h2>
            <p className="mt-3 max-w-prose text-sm">{brief.audience}</p>
            {brief.review && (
              <div className="mt-5 text-sm">
                <h3 className="text-lg">{brief.review.approved ? "The reviewer approved it" : "The reviewer still has notes"}{brief.review.revisions > 0 && " after one round of changes"}</h3>
                <p className="mt-1 text-white/85">{brief.review.summary}</p>
                {brief.review.fixes.length > 0 && <ul className="mt-2 grid gap-1.5">{brief.review.fixes.map((f) => <li key={f.where + f.fix} className="border-l-4 border-magenta pl-3"><span className="font-medium">{f.where}:</span> {f.problem} {f.fix}</li>)}</ul>}
              </div>
            )}
          </div>
          {brief.findings && (
            <div>
              <h3 className="text-lg">What your records showed</h3>
              <ul className="mt-3 grid gap-2.5 text-sm">{brief.findings.map((f) => <li key={f.insight} className="border-l-4 border-cyan pl-3">{f.insight}</li>)}</ul>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="content">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="content">Posts, email and ads</h2>
          {posts[0]?.scheduled_at && <Link href={`/calendar?date=${posts[0].scheduled_at.slice(0, 10)}`} className="text-sm font-semibold text-primary underline-offset-4 hover:underline">See on the calendar</Link>}
        </div>
        {items.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No content belongs to this campaign yet.</p> : (
          <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-2">{items.map((i) => <ContentCard key={i.id} item={i} posts={posts.filter((p) => p.content_item_id === i.id)} name={business.name} />)}</div>
        )}
      </section>
    </div>
  );
}
