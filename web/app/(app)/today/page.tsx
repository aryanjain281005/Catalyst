import type { Metadata } from "next";
import Link from "next/link";
import { Insights } from "@/components/dashboard/insights";
import { CardActions } from "@/components/today/action-card";
import { PushButton } from "@/components/today/push-button";
import { RadarPlan } from "@/components/today/radar-plan";
import { WhatsAppSample } from "@/components/today/whatsapp-sample";
import { isDemoMode } from "@/lib/env";
import { festivalRadar, MIN_ORDERS, WINDOW_DAYS } from "@/lib/services/radar";
import { pushReady, vapidPublicKey } from "@/lib/push";
import type { ActionKind } from "@/lib/data/types";
import { requireContext } from "@/lib/context";
import { ago, count, day, dayYear, money } from "@/lib/format";
import { cardMessage } from "@/lib/services/action-messages";
import { GROUPS, groupOf, RECOVERY_DAYS, todayList, type TodayCard } from "@/lib/services/actions";
import { currentInsight } from "@/lib/services/analytics";
import { leakReport } from "@/lib/services/leaks";
import { MIN_RATE_N, weekView } from "@/lib/services/week";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Today" };

const TITLE: Record<ActionKind, (name: string, c: TodayCard) => string> = {
  new_enquiry: (n) => `Reply to ${n}`,
  open_question: (n) => `Answer ${n}'s question`,
  advance_due: (n) => `Collect ${n}'s advance`,
  order_due: (n, c) => `Get ${n}'s order ready${c.order?.due_on ? ` for ${day(c.order.due_on)}` : ""}`,
  quote_expiring: (n, c) => `${n}'s quote runs out ${c.quote ? day(c.quote.valid_until) : "soon"}`,
  quote_unanswered: (n) => `Nudge ${n} about the quote`,
  review_ask: (n) => `Ask ${n} for a review`,
  reorder: (n) => `Ask ${n} about a new order`,
  occasion: (n) => `Write to ${n} before their occasion`,
  gone_quiet: (n) => `Check in with ${n}`,
};

/** Kinds whose next step is somewhere else in the app rather than a ready message. */
const ELSEWHERE: Partial<Record<ActionKind, (c: TodayCard) => { href: string; label: string }>> = {
  gone_quiet: (c) => ({ href: `/leads/${c.lead_id}#followups`, label: "Write a follow-up" }),
  open_question: (c) => ({ href: `/leads/${c.lead_id}#from-chat`, label: "Answer it" }),
  order_due: () => ({ href: "/orders", label: "Open orders" }),
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

function Rupees({ c }: { c: TodayCard }) {
  if (c.kind === "order_due") return <><p className="figure text-4xl">{money(c.expected_inr ?? 0)}</p><p className="text-sm text-muted-foreground">to collect at delivery</p></>;
  if (c.expected_inr === null || c.probability === null) return <p className="text-sm text-muted-foreground">No money on it directly</p>;
  const basis = c.evidence.basis;
  return (
    <>
      <p className="figure text-4xl" title="Expected rupees: the chance times the amount">{money(c.expected_inr)}</p>
      <p className="text-sm">{pct(c.probability)} chance of {money(basis?.of ?? 0)}</p>
      <p className="text-sm text-muted-foreground">
        {basis?.starting ? <>Starting estimate ({basis.n === 0 ? "none of your own yet" : `${basis.n} past ${basis.n === 1 ? "case" : "cases"}`})</> : <>{pct(c.prob_low!)} to {pct(c.prob_high!)}, from {basis?.n} past cases</>}
      </p>
    </>
  );
}

function Evidence({ c }: { c: TodayCard }) {
  const e = c.evidence;
  const when = e.at ? ` ${ago(e.at)}` : "";
  return (
    <p className="mt-1.5 text-muted-foreground">
      <Link href={e.href} className="underline decoration-magenta decoration-2 underline-offset-4 hover:bg-yellow hover:text-key">{e.note}{when}</Link>{e.after}
      {e.words && <>: <q className="text-foreground">{e.words}</q></>}
    </p>
  );
}

async function Cards() {
  const { db, business } = await requireContext();
  const [list, origin, radar] = await Promise.all([todayList(db, business), siteUrl(), festivalRadar(db)]);
  const { top, rest, recovered } = list;
  const expected = top.reduce((s, c) => s + (c.expected_inr ?? 0), 0);
  const next = (c: TodayCard) => ({ send: cardMessage(c, business, origin) !== null, link: ELSEWHERE[c.kind]?.(c) ?? null });
  return (
    <>
      <header>
        <h1>{top.length === 0 ? "Nothing waiting on you" : `${top.length} money ${top.length === 1 ? "move" : "moves"} for today`}</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">
          {top.length === 0 ? "No customer is waiting, no quote is going cold and no payment is due. New cards come as leads write, quotes age and orders move." : <>About {money(expected)} rides on these. Each chance is counted from your own past leads, quotes and orders.</>}
        </p>
        <p className="mt-2 max-w-prose">
          {recovered.all.orders > 0
            ? <><strong>{money(recovered.week.rupees)}</strong> this week, {money(recovered.all.rupees)} in all, came from {recovered.all.orders} {recovered.all.orders === 1 ? "order" : "orders"} placed within {RECOVERY_DAYS} days after you finished a card for that lead.</>
            : <span className="text-muted-foreground">When an order comes within {RECOVERY_DAYS} days after you finish a card for that lead, its rupees are counted here.</span>}
        </p>
      </header>
      {top.length > 0 && (
        <ol className="grid gap-4" aria-label="Today's cards, most important first">
          {top.map((c) => (
            <li key={c.id} className="sheet grid gap-4 p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_14rem]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-muted-foreground">{GROUPS[groupOf(c.kind)].name}</p>
                <h2 className="mt-1 text-2xl"><Link href={`/leads/${c.lead_id}`} className="underline-offset-4 hover:underline">{TITLE[c.kind](c.lead.name, c)}</Link></h2>
                <Evidence c={c} />
              </div>
              <div className="md:text-right"><Rupees c={c} /></div>
              <div className="md:col-span-2"><CardActions id={c.id} {...next(c)} /></div>
            </li>
          ))}
        </ol>
      )}
      {rest.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer font-semibold text-primary underline-offset-4 hover:underline">{rest.length} more {rest.length === 1 ? "card" : "cards"}, most rupees first in each kind</summary>
          <ul className="mt-4 grid gap-2">
            {rest.map((c) => (
              <li key={c.id} className="grid gap-x-4 gap-y-2 border-b pb-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <Link href={`/leads/${c.lead_id}`} className="font-semibold underline-offset-4 hover:underline">{TITLE[c.kind](c.lead.name, c)}</Link>
                  <p className="truncate text-sm text-muted-foreground">{c.evidence.note}{c.evidence.at && ` ${ago(c.evidence.at)}`}{c.evidence.after}{c.expected_inr !== null && `, ${money(c.expected_inr)} expected`}</p>
                </div>
                <CardActions id={c.id} {...next(c)} />
              </li>
            ))}
          </ul>
        </details>
      )}
      <Radar {...radar} />
      {isDemoMode() && (
        <section aria-labelledby="whatsapp" className="grid gap-3">
          <h2 id="whatsapp">Messages to your WhatsApp number</h2>
          <p className="max-w-prose text-muted-foreground">Once your number is connected, messages customers send it arrive here by themselves, along with the replies you send from the WhatsApp Business app. Nothing is sent from Catalyst. The demo has no number, so this plays a recorded message through the same steps.</p>
          <div><WhatsAppSample /></div>
        </section>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{list.doneToday} done today{list.snoozed > 0 && `, ${list.snoozed} snoozed`}.</p>
        {pushReady() && <PushButton publicKey={vapidPublicKey()!} />}
      </div>
    </>
  );
}

/** Festivals three to six weeks away, beside last year's orders around the same days. */
function Radar({ firstYear, cards }: Awaited<ReturnType<typeof festivalRadar>>) {
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="radar" className="grid gap-4">
      <div>
        <h2 id="radar" className="text-3xl">Festivals coming up</h2>
        <p className="mt-1 max-w-prose text-muted-foreground">
          {firstYear ? "Three to six weeks away. Your orders from around these days start counting next year." : `Three to six weeks away, with what you sold ${WINDOW_DAYS} days either side of the same festival last year. Festivals with fewer than ${MIN_ORDERS} orders then are left out.`}
        </p>
      </div>
      <ul className="grid gap-4 md:grid-cols-2">
        {cards.map((c) => (
          <li key={c.key} className="sheet grid content-start gap-3 p-5">
            <h3 className="text-2xl">{c.name}, {day(c.date)}</h3>
            <p className="text-sm text-muted-foreground">In {c.days} days.{c.approximate && " The date depends on the moon and may move by a day."} <a href={c.source} className="underline underline-offset-4 hover:text-foreground">Date from the government holiday list</a>.</p>
            {c.last && c.last.orders > 0 ? (
              <p>Around {c.name} last year ({day(c.last.from)} to {dayYear(c.last.to)}): <strong>{c.last.orders} {c.last.orders === 1 ? "order" : "orders"}, {money(c.last.rupees)}</strong>, from {c.last.customers} {c.last.customers === 1 ? "customer" : "customers"}. {c.last.reachable} of them agreed to offers and can be messaged.</p>
            ) : <p className="text-muted-foreground">No history yet: no orders from around this festival last year.</p>}
            {c.last && c.last.reachable > 0 && <div><RadarPlan festival={c.key} name={c.name} /></div>}
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Week() {
  const { db } = await requireContext();
  const [week, insight, { leaks: [leak] }] = await Promise.all([weekView(db), currentInsight(db), leakReport(db)]);
  return (
    <>
      <header>
        <h1>This week</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">The last 7 days against the 7 before, counted from your records. A rate shows once it rests on {MIN_RATE_N} cases or more.</p>
      </header>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
        {week.counts.map((c) => (
          <div key={c.label}>
            <dt className="text-sm font-semibold text-muted-foreground">{c.label}</dt>
            <dd className="figure mt-1 text-5xl">{c.money ? money(c.now) : c.now}</dd>
            <dd className="text-sm text-muted-foreground">{c.money ? money(c.before) : c.before} the week before</dd>
          </div>
        ))}
      </dl>
      <section aria-labelledby="rates" className="grid gap-4">
        <h2 id="rates">Rates</h2>
        <ul className="grid gap-3 md:grid-cols-3">
          {week.rates.map((r) => (
            <li key={r.label} className="sheet p-5">
              <h3 className="text-lg">{r.label}</h3>
              {r.now.rate === null
                ? <p className="mt-2">Not enough yet: {r.now.n} {r.now.n === 1 ? "case" : "cases"} this week.</p>
                : <><p className="figure mt-2 text-5xl">{pct(r.now.rate)}</p><p className="text-sm">{r.now.successes} of {r.now.n}. Likely between {pct(r.now.low!)} and {pct(r.now.high!)}.</p></>}
              <p className="mt-1 text-sm text-muted-foreground">Week before: {r.before.rate === null ? `${r.before.n} ${r.before.n === 1 ? "case" : "cases"}, too few to show` : `${pct(r.before.rate)}, ${r.before.successes} of ${r.before.n}`}.</p>
              <p className="mt-3 text-sm text-muted-foreground">{r.definition}</p>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="risk" className="grid gap-3">
        <h2 id="risk">Quotes at risk</h2>
        {week.atRisk.length === 0 ? <p className="text-muted-foreground">No open quote has gone two days without a reply or runs out within two days.</p> : (
          <>
            <p className="text-muted-foreground">{money(week.atRiskTotal)} in {week.atRisk.length} open {week.atRisk.length === 1 ? "quote" : "quotes"} quiet for two days or running out within two.</p>
            <ul className="grid gap-2">
              {week.atRisk.map((q) => (
                <li key={q.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-b pb-2 sm:grid-cols-[14rem_minmax(0,1fr)_auto]">
                  <Link href={`/leads/${q.lead.id}#quotes`} className="truncate font-semibold underline-offset-4 hover:underline">{q.lead.name}</Link>
                  <span className="text-sm text-muted-foreground max-sm:order-last max-sm:col-span-2">{q.viewed ? "Opened" : "Not opened"}{q.sent_at && `, sent ${ago(q.sent_at)}`}, valid until {day(q.valid_until)}</span>
                  <span className="font-semibold tabular-nums">{money(q.total)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {leak && (
        <section aria-labelledby="fix" className="grid gap-3">
          <h2 id="fix">Fix this week</h2>
          <p className="max-w-prose"><span className="font-semibold">{leak.title}: {money(leak.rupees)}</span> across {count(leak.rows.length, leak.noun)}, the largest leak in your records. {leak.definition}</p>
          <p className="flex flex-wrap gap-x-6 gap-y-2"><Link href={leak.fix.href} className="font-semibold underline underline-offset-4">{leak.fix.label}</Link><Link href="/insights/leaks" className="underline underline-offset-4">See every leak</Link></p>
        </section>
      )}
      <Insights insight={insight} written={insight && ago(insight.created_at)} reads="the numbers on the dashboard" />
    </>
  );
}

const TABS = { today: "Today", week: "This week" } as const;

/** The first screen after signing in: what to do now, and how the week went. */
export default async function TodayPage({ searchParams }: PageProps<"/today">) {
  const { tab: asked } = await searchParams;
  const tab = asked === "week" ? "week" : "today";
  return (
    <div className="grid grid-cols-1 gap-8">
      <nav aria-label="Today or this week" className="flex gap-6 border-b-2">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((key) => (
          <Link key={key} href={key === "today" ? "/today" : "/today?tab=week"} aria-current={key === tab ? "page" : undefined}
            className="-mb-0.5 border-b-[3px] border-transparent pb-2.5 font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground">{TABS[key]}</Link>
        ))}
      </nav>
      {tab === "week" ? <Week /> : <Cards />}
    </div>
  );
}
