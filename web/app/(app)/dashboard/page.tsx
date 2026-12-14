import type { Metadata } from "next";
import Link from "next/link";
import { BandTag, ScoreBars } from "@/components/leads/score";
import { requireContext } from "@/lib/context";
import { ago, label, money, when } from "@/lib/format";
import { getOverview } from "@/lib/services/overview";

export const metadata: Metadata = { title: "Dashboard" };

const STAGE_COLORS: Record<string, string> = {
  new: "bg-cyan", contacted: "bg-cyan/70", qualified: "bg-overprint/70", proposal: "bg-overprint", won: "bg-magenta", lost: "bg-border",
};

export default async function DashboardPage() {
  const { db, business } = await requireContext();
  const data = await getOverview(db);

  if (data.total === 0) {
    return (
      <div className="max-w-lg py-16">
        <h1 className="text-4xl">{business.name} is set up</h1>
        <p className="mt-3 text-muted-foreground">There are no leads yet. Once leads arrive, this page shows where each one stands and what they&rsquo;re worth.</p>
      </div>
    );
  }

  const busiest = Math.max(...data.sources.map((s) => s.count));
  return (
    <div className="grid grid-cols-1 gap-10">
      <header>
        <h1 className="text-4xl">
          {money(data.openValue)} is still in play
        </h1>
        <p className="mt-2 text-muted-foreground">
          {data.newThisWeek} new leads in the last 7 days. {data.won} of {data.closed} closed leads became orders, worth {money(data.revenue)}.
        </p>
      </header>

      <section aria-labelledby="pipeline">
        <h2 id="pipeline" className="text-xl">Where {data.total} leads stand</h2>
        <div className="mt-4 flex h-14 gap-0.5 overflow-hidden rounded-md" aria-hidden>
          {data.stages.filter((s) => s.count).map((s) => (
            <div key={s.status} className={STAGE_COLORS[s.status]} style={{ flexGrow: s.count }} />
          ))}
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-4 sm:grid-cols-6">
          {data.stages.map((s) => (
            <div key={s.status} className="flex flex-col-reverse">
              <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className={`size-2.5 rounded-full ${STAGE_COLORS[s.status]}`} aria-hidden />
                {label(s.status)}
              </dt>
              <dd className="text-2xl font-semibold tabular-nums">{s.count}</dd>
            </div>
          ))}
        </dl>
      </section>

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
                <div className="flex items-center justify-between text-xs text-muted-foreground"><BandTag band={l.band} />{l.last_contacted_at ? `Contacted ${ago(l.last_contacted_at)}` : "Never contacted"}</div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.1fr]">
        <div className="grid grid-cols-1 content-start gap-10">
          <section aria-labelledby="sources">
            <h2 id="sources" className="text-xl">Where leads come from</h2>
            <ul className="mt-4 grid gap-3">
              {data.sources.map((s) => (
                <li key={s.source} className="grid grid-cols-[5rem_1fr_7.5rem] items-center gap-3 text-sm">
                  <span>{label(s.source)}</span>
                  <span className="h-5 overflow-hidden rounded-sm bg-muted" aria-hidden>
                    <span className="block h-full bg-overprint" style={{ width: `${(s.count / busiest) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums">{s.count} leads, {s.won} won</span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="posts">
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
      </div>
    </div>
  );
}
