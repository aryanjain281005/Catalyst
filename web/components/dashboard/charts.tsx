import Link from "next/link";
import { label, money } from "@/lib/format";
import type { Analytics } from "@/lib/services/analytics";

type Styled = { className?: string };
const pct = (part: number, whole: number) => `${whole ? (part / whole) * 100 : 0}%`;

/** How far leads got. Each bar is measured against everyone who arrived. */
export function Funnel({ funnel, lost, className = "" }: Pick<Analytics, "funnel" | "lost"> & Styled) {
  const all = funnel[0].count;
  const weakest = funnel.slice(1).filter((s) => s.fromPrevious !== null).sort((a, b) => a.fromPrevious! - b.fromPrevious!)[0];
  const before = weakest && funnel[funnel.indexOf(weakest) - 1];
  return (
    <section aria-labelledby="funnel" className={`sheet p-5 sm:p-6 ${className}`}>
      <h2 id="funnel" className="text-3xl">{weakest ? `The weakest step is ${before.stage} to ${weakest.stage}` : "How far leads get"}</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">How many of {all} leads have reached each stage so far. {lost} were lost along the way</p>
      <ol className="mt-5 grid gap-2.5">
        {funnel.map((s) => (
          <li key={s.stage} className="grid grid-cols-[4.75rem_minmax(0,1fr)_auto] items-center gap-3 text-sm">
            <span>{label(s.stage)}</span>
            <span className="screen h-9 text-overprint/35" aria-hidden><span className={`block h-full ${s.stage === "won" ? "bg-yellow" : "bg-overprint"}`} style={{ width: pct(s.count, all) }} /></span>
            <span className="w-28 text-right sm:w-32 tabular-nums"><strong className="font-semibold">{s.count}</strong> <span className={s === weakest ? "font-medium text-magenta-ink" : "text-muted-foreground"}>{s.fromPrevious === null ? "arrived" : `${s.fromPrevious}% went on`}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Leads per source, with the part that ordered drawn inside in the darker ink. */
export function Sources({ sources, className = "" }: Pick<Analytics, "sources"> & Styled) {
  const most = Math.max(1, ...sources.map((s) => s.leads));
  const best = sources.filter((s) => s.leads >= 10 && s.orders > 1).sort((a, b) => b.rate! - a.rate!)[0];
  return (
    <section aria-labelledby="sources" className={`sheet p-5 sm:p-6 ${className}`}>
      <h2 id="sources" className="text-3xl">{best ? `${label(best.source)} leads buy most often` : "Where leads come from"}</h2>
      <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="screen size-3 text-overprint/60" aria-hidden />Leads</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 bg-overprint" aria-hidden />Became orders</span>
      </p>
      <table className="mt-4 w-full text-sm tabular-nums">
        <thead className="sr-only"><tr><th>Source</th><th>Chart</th><th>Orders and leads</th><th>Revenue</th></tr></thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.source}>
              <th scope="row" className="w-20 py-1.5 text-left font-normal">{label(s.source)}</th>
              <td className="py-1.5" aria-hidden><span className="screen relative block h-6 text-overprint/60" style={{ width: pct(s.leads, most) }}><span className="absolute inset-y-0 left-0 bg-overprint" style={{ width: pct(s.orders, s.leads) }} /></span></td>
              <td className="w-28 py-1.5 pl-3 text-right whitespace-nowrap"><strong className="font-semibold">{s.rate}%</strong> <span className="text-muted-foreground">{s.orders} of {s.leads}</span></td>
              <td className="w-20 py-1.5 text-right">{money(s.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const BAND = { hot: { fill: "bg-magenta", note: "60 and up" }, warm: { fill: "bg-yellow", note: "35 to 59" }, cold: { fill: "bg-chart-5", note: "Under 35" } };

/** Open leads by priority score, in steps of ten. */
export function Scores({ priorities, bands, openCount, className = "" }: Pick<Analytics, "priorities" | "bands" | "openCount"> & Styled) {
  const most = Math.max(1, ...priorities.map((p) => p.count));
  return (
    <section aria-labelledby="scores" className={`sheet p-5 sm:p-6 ${className}`}>
      <h2 id="scores" className="text-3xl">{bands[0].count} of {openCount} open leads are hot</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">Open leads by priority score, out of 100</p>
      <div className="mt-5 flex h-36 items-end gap-0.5" aria-hidden>
        {priorities.map((p) => (
          <div key={p.from} title={`Priority ${p.from} to ${p.from === 90 ? 100 : p.from + 9}: ${p.count} leads`} className="group flex h-full flex-1 flex-col items-center justify-end">
            <span className="mb-1 text-xs tabular-nums text-muted-foreground group-hover:text-foreground">{p.count || ""}</span>
            {/* The 30s hold both cold and warm leads, since warm starts at 35. */}
            <span className={`w-full ${p.from >= 60 ? BAND.hot.fill : p.from >= 40 ? BAND.warm.fill : p.from === 30 ? "bg-[linear-gradient(90deg,var(--chart-5)_50%,var(--yellow)_50%)]" : BAND.cold.fill}`} style={{ height: `${(p.count / most) * 80}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5 border-t pt-1 text-center text-xs text-muted-foreground tabular-nums" aria-hidden>{priorities.map((p) => <span key={p.from} className="flex-1">{p.from}</span>)}</div>
      <dl className="mt-5 grid grid-cols-3 gap-3">
        {bands.map((b) => (
          <div key={b.band}>
            <dt className="flex items-center gap-1.5 text-sm font-semibold"><span className={`size-3 ${BAND[b.band].fill}`} aria-hidden />{label(b.band)}</dt>
            <dd className="text-sm text-muted-foreground tabular-nums">{BAND[b.band].note}<br />{b.count} worth {money(b.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Revenue minus spend, either side of zero. */
export function CampaignReturns({ campaigns }: Pick<Analytics, "campaigns">) {
  const profit = (c: Analytics["campaigns"][number]) => c.revenue - c.spend;
  const widest = Math.max(1, ...campaigns.map((c) => Math.abs(profit(c))));
  const paid = campaigns.filter((c) => c.spend > 0);
  const ahead = paid.filter((c) => profit(c) > 0).length;
  return (
    <section aria-labelledby="returns">
      <h2 id="returns" className="text-4xl">{paid.length ? `${ahead} of ${paid.length} campaigns made money` : "Campaign results"}</h2>
      <p className="mt-2 text-muted-foreground">Revenue from each campaign&rsquo;s leads, minus what it cost</p>
      {campaigns.length === 0 ? <p className="mt-4">No campaigns have run yet. <Link href="/campaigns/new" className="font-semibold text-primary underline-offset-4 hover:underline">Build one</Link></p> : (
        <ul className="mt-6 grid gap-6">
          {campaigns.map((c) => (
            <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)_9rem]">
              <div className="min-w-0">
                <Link href={`/campaigns/${c.id}`} className="block truncate font-semibold underline-offset-4 hover:underline">{c.name}</Link>
                <p className="text-sm text-muted-foreground tabular-nums">{money(c.spend)} spent, {c.leads} leads, {c.orders} orders</p>
              </div>
              <div className="relative grid h-10 grid-cols-2 max-lg:order-last max-lg:col-span-2 max-lg:h-6" aria-hidden>
                <span className="flex justify-end">{profit(c) < 0 && <span className="h-full bg-magenta" style={{ width: pct(-profit(c), widest) }} />}</span>
                <span>{profit(c) > 0 && <span className="block h-full bg-cyan" style={{ width: pct(profit(c), widest) }} />}</span>
                <span className="absolute -inset-y-2 left-1/2 w-0.5 -translate-x-1/2 bg-foreground" />
              </div>
              <span className="figure text-right text-3xl">{c.spend === 0 ? "No spend" : `${profit(c) >= 0 ? "+" : "−"}${money(Math.abs(profit(c)))}`}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
