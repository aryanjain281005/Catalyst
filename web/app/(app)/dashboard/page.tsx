import type { Metadata } from "next";
import Link from "next/link";
import { CampaignReturns, Funnel, Scores, Sources } from "@/components/dashboard/charts";
import { FormLink } from "@/components/app/form-link";
import { ImportLeads } from "@/components/leads/import-leads";
import { AddLead } from "@/components/leads/lead-form";
import { formsOpen } from "@/lib/public-shop";
import { siteUrl } from "@/lib/site";
import { Insights } from "@/components/dashboard/insights";
import { TrendChart } from "@/components/dashboard/trend-chart";
import { PlatformTag } from "@/components/calendar/platform";
import { SendDue } from "@/components/followups/send-due";
import { Loop } from "@/components/dashboard/loop";
import { BandTag, ScoreBars, ScoreDiscs } from "@/components/leads/score";
import { buttonVariants } from "@/components/ui/button";
import { requireContext } from "@/lib/context";
import { ago, label, money, when } from "@/lib/format";
import { RECOVERY_DAYS } from "@/lib/services/actions";
import { currentInsight, getAnalytics, type Analytics } from "@/lib/services/analytics";

export const metadata: Metadata = { title: "Dashboard" };

const START = [
  { title: "Add a lead", text: "Someone who asked about a price today, by phone or in person.", action: <AddLead campaigns={[]} /> },
  { title: "Import a spreadsheet", text: "A CSV of people who have already asked about your products.", action: <ImportLeads /> },
];

export default async function DashboardPage() {
  const { db, business } = await requireContext();
  const [data, insight] = await Promise.all([getAnalytics(db), currentInsight(db)]);

  if (data.total === 0) {
    return (
      <div className="max-w-3xl py-8 sm:py-12">
        <h1>{business.name} is set up</h1>
        <p className="mt-3 max-w-prose text-lg text-muted-foreground">Bring in your first leads. This page then shows who to contact first and what they&rsquo;re worth.</p>
        <ul className="mt-10 divide-y border-y">
          {START.map(({ title, text, action }) => (
            <li key={title} className="grid items-center gap-x-8 gap-y-4 py-6 sm:grid-cols-[1fr_auto]">
              <div><h2>{title}</h2><p className="mt-1 max-w-prose text-muted-foreground">{text}</p></div>
              {action}
            </li>
          ))}
          <li className="py-6">
            <h2>Share your enquiry form</h2>
            <p className="mt-1 max-w-prose text-muted-foreground">Put the link in your Instagram bio or the QR code on your counter. Everyone who fills it in lands here with a score.</p>
            <FormLink url={`${await siteUrl()}/f/${business.public_slug}`} name={business.public_slug} open={formsOpen()} />
          </li>
        </ul>
      </div>
    );
  }

  const { week, followups, loop } = data;
  const figures: [string, number, number, (n: number) => string][] = [
    ["New leads", week.leads.now, week.leads.before, String], ["Replies", week.replies.now, week.replies.before, String],
    ["Orders", week.orders.now, week.orders.before, String], ["Revenue", week.revenue.now, week.revenue.before, money],
    ["Collected", data.money.collectedThisWeek.now, data.money.collectedThisWeek.before, money],
  ];
  const waiting = [
    [followups.toApprove, "follow-up drafts to approve", "/followups"], [data.postsToApprove, "post drafts to approve", "/content"],
    [followups.quiet, "leads gone quiet", "/followups"],
  ].filter(([n]) => n) as [number, string, string][];
  const [top, ...queue] = data.first;

  return (
    <div className="grid grid-cols-1 gap-12 sm:gap-16">
      <SendDue due={data.overdue.messages} />
      <SendDue due={data.overdue.posts} path="/api/posts/run-due" noun="post" />
      <header className="grid grid-cols-1 items-center gap-8 xl:grid-cols-[1.15fr_1fr] xl:gap-12">
        <div className="min-w-0">
          <h1 className="text-[clamp(3.25rem,2rem+5.4vw,7.5rem)] leading-[0.86]">{top ? `Call ${top.name} first` : `${money(data.openValue)} is still in play`}</h1>
          {top && (
            <>
              <p className="mt-6 max-w-xl text-lg">
                Wants a {top.interest ? top.interest[0].toLowerCase() + top.interest.slice(1) : "quote"} worth {money(top.est_value)}. {label(top.status)} stage, {top.last_contacted_at ? `last contacted ${ago(top.last_contacted_at)}` : "never contacted"}.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href={`/leads/${top.id}`} className={buttonVariants({ size: "lg" })}>See why</Link>
                <Link href={`/copilot?lead=${top.id}`} className={buttonVariants({ size: "lg", variant: "outline" })}>Ask the Copilot</Link>
              </div>
            </>
          )}
        </div>
        {top && <ScoreDiscs fit={top.fit} engagement={top.engagement} priority={top.priority} className="mx-auto max-w-xl" />}
      </header>

      <DueNow due={data.due} />

      {queue.length > 0 && (
        <section aria-labelledby="queue" className="-mt-6">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="queue">Then these four</h2>
            <Link href="/leads" className="text-sm font-semibold text-primary underline-offset-4 hover:underline">See all leads</Link>
          </div>
          <ol className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {queue.map((l) => (
              <li key={l.id} className="sheet relative p-4 transition-colors hover:bg-accent">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/leads/${l.id}`} className="block truncate font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring">{l.name}</Link>
                    <p className="truncate text-sm text-muted-foreground">{l.interest}</p>
                  </div>
                  <span className="figure text-5xl text-overprint">{l.priority}</span>
                </div>
                <div className="mt-3"><ScoreBars fit={l.fit} engagement={l.engagement} /></div>
                <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground"><BandTag band={l.band} /><span className="text-right">{l.last_contacted_at ? `Contacted ${ago(l.last_contacted_at)}` : "Never contacted"}</span></div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Loop loop={loop} />

      <section aria-labelledby="week" className="grid grid-cols-1 gap-x-12 gap-y-8 xl:grid-cols-[1fr_2fr]">
        <div>
          <h2 id="week" className="text-4xl">{money(data.openValue)} is still in play</h2>
          <p className="mt-3 text-muted-foreground">{data.openCount} open leads. {data.won} of {data.closed} closed leads became orders, worth {money(data.revenue)}.</p>
          {data.money.orders > 0 && <p className="mt-2 text-muted-foreground">{data.money.repeats > 0 && <>With {data.money.repeats} repeat {data.money.repeats === 1 ? "order" : "orders"} from past customers, orders add up to {money(data.money.booked)}. </>}{money(data.money.collected)} is collected, from payments you recorded. <Link href="/orders" className="font-semibold text-primary underline-offset-4 hover:underline">{money(data.money.toCollect)} still to collect</Link>.</p>}
          <p className="mt-2 text-muted-foreground">{data.money.recovered.orders > 0
            ? <>{money(data.money.recovered.rupees)} came from {data.money.recovered.orders} {data.money.recovered.orders === 1 ? "order" : "orders"} placed within {RECOVERY_DAYS} days after a <Link href="/today" className="font-semibold text-primary underline-offset-4 hover:underline">Today</Link> card for that lead was done. That shows timing, not proof the card caused it.</>
            : <>Orders that come within {RECOVERY_DAYS} days after a <Link href="/today" className="font-semibold text-primary underline-offset-4 hover:underline">Today</Link> card for that lead is done will be counted here.</>}</p>
          {waiting.length > 0 && (
            <ul className="mt-5 grid gap-1.5 text-sm">
              {waiting.map(([n, text, href]) => <li key={text}><Link href={href} className="font-semibold text-primary underline-offset-4 hover:underline">{n} {text}</Link></li>)}
            </ul>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-5" aria-label="The last 7 days">
          {figures.map(([name, now, before, format]) => {
            const most = Math.max(now, before, 1);
            return (
              <div key={name} className="flex flex-col">
                <dt className="text-sm font-medium">{name} this week</dt>
                <dd className="mt-1 flex flex-1 flex-col">
                  <span className="figure text-[clamp(2.25rem,1.7rem+1.5vw,3.5rem)]">{format(now)}</span>
                  <span className="mt-3 grid gap-1" aria-hidden>
                    <span className="h-3 rounded-r-sm bg-overprint" style={{ width: `${(now / most) * 100}%` }} />
                    <span className="screen h-3 text-overprint/70" style={{ width: `${(before / most) * 100}%` }} />
                  </span>
                  <span className="mt-2 text-sm text-muted-foreground">{format(before)} the week before</span>
                </dd>
              </div>
            );
          })}
        </dl>
      </section>

      <Insights insight={insight} written={insight && ago(insight.created_at)} />

      <div className="grid grid-cols-1 gap-x-4 gap-y-4 xl:grid-cols-6">
        <TrendChart daily={data.daily} className="xl:col-span-4" />
        <Scores priorities={data.priorities} bands={data.bands} openCount={data.openCount} className="xl:col-span-2" />
        <Funnel funnel={data.funnel} lost={data.lost} className="xl:col-span-3" />
        <Sources sources={data.sources} className="xl:col-span-3" />
      </div>

      <CampaignReturns campaigns={data.campaigns} />

      <div className="grid grid-cols-1 gap-12 xl:grid-cols-2">
        <section aria-labelledby="activity">
          <h2 id="activity">Latest activity</h2>
          <ul className="mt-3 divide-y">
            {data.recent.map((a) => (
              <li key={a.id} className="flex items-baseline justify-between gap-4 py-3 text-sm">
                <p className="min-w-0"><Link href={`/leads/${a.lead_id}`} className="font-semibold underline-offset-4 hover:underline">{a.leadName}</Link> <span className="text-muted-foreground">{a.body}</span></p>
                <time dateTime={a.occurred_at} className="shrink-0 text-muted-foreground">{ago(a.occurred_at)}</time>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="posts">
          <div className="flex items-baseline justify-between gap-4"><h2 id="posts">Next posts</h2><Link href="/calendar" className="text-sm font-semibold text-primary underline-offset-4 hover:underline">Open calendar</Link></div>
          {data.upcoming.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nothing is scheduled.</p>
          ) : (
            <ul className="mt-3 divide-y">
              {data.upcoming.map((p) => (
                <li key={p.id} className="py-3 text-sm">
                  <p className="truncate font-medium">{p.caption}</p>
                  <p className="mt-0.5 flex gap-3 text-muted-foreground"><PlatformTag platform={p.platform} />{when(p.scheduled_at!)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** What only the owner can send: WhatsApp and LinkedIn messages, and social posts. */
function DueNow({ due }: { due: Analytics["due"] }) {
  const { messages, posts } = due;
  if (messages.length === 0 && posts === 0) return null;
  const names = [...new Set(messages.map((m) => m.name))];
  const channels = [...new Set(messages.map((m) => m.channel))];
  const what = `${channels.length === 1 ? `${label(channels[0])} ` : ""}message${messages.length === 1 ? "" : "s"}`;
  return (
    <section aria-labelledby="due" className="-mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-xl bg-yellow px-6 py-5 text-key">
      <div className="min-w-0">
        <h2 id="due">{messages.length > 0 ? `${messages.length} ${what} due now` : `${posts} post${posts === 1 ? "" : "s"} due now`}</h2>
        <p className="mt-1">
          {messages.length > 0 ? `To ${new Intl.ListFormat("en-IN").format(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names)}. Already approved, they only need your click.` : "Copy the caption, post it, then mark it as posted."}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        {messages.length > 0 && <Link href="/followups?tab=ready" className={buttonVariants({ size: "lg" })}>Send {messages.length === 1 ? "it" : "them"}</Link>}
        {posts > 0 && <Link href="/calendar" className={buttonVariants({ size: "lg", variant: messages.length > 0 ? "outline" : "default" })}>{messages.length > 0 ? `${posts} post${posts === 1 ? "" : "s"} due too` : "Open calendar"}</Link>}
      </div>
    </section>
  );
}
