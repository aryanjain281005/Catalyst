import Link from "next/link";
import { label, money } from "@/lib/format";
import type { Analytics } from "@/lib/services/analytics";

const pct = (part: number, whole: number) => `${whole ? (part / whole) * 100 : 0}%`;

/** How far leads got. Each bar is measured against everyone who arrived. */
export function Funnel({ funnel, lost }: Pick<Analytics, "funnel" | "lost">) {
  const all = funnel[0].count;
  const weakest = funnel.slice(1).filter((s) => s.fromPrevious !== null).sort((a, b) => a.fromPrevious! - b.fromPrevious!)[0];
  const before = weakest && funnel[funnel.indexOf(weakest) - 1];
  return (
    <section aria-labelledby="funnel" className="rounded-lg border bg-card p-6">
      <h2 id="funnel" className="text-xl">{weakest ? `The weakest step is ${before.stage} to ${weakest.stage}` : "How far leads get"}</h2>
      <p className="text-sm text-muted-foreground">How many of {all} leads have reached each stage so far. {lost} were lost along the way</p>
      <ol className="mt-5 grid gap-2.5">
        {funnel.map((s) => (
          <li key={s.stage} className="grid grid-cols-[5rem_1fr_auto] items-center gap-3 text-sm">
            <span>{label(s.stage)}</span>
            <span className="h-7" aria-hidden><span className="block h-full rounded-r-sm bg-overprint-light" style={{ width: pct(s.count, all) }} /></span>
            <span className="w-32 text-right tabular-nums"><strong className="font-semibold">{s.count}</strong> <span className={s === weakest ? "font-medium text-magenta" : "text-muted-foreground"}>{s.fromPrevious === null ? "arrived" : `${s.fromPrevious}% went on`}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Leads per source, with the part that ordered drawn inside in the darker ink. */
export function Sources({ sources }: Pick<Analytics, "sources">) {
  const most = Math.max(...sources.map((s) => s.leads));
  const best = sources.filter((s) => s.leads >= 10 && s.orders > 1).sort((a, b) => b.rate! - a.rate!)[0];
  return (
    <section aria-labelledby="sources" className="rounded-lg border bg-card p-6">
      <h2 id="sources" className="text-xl">{best ? `${label(best.source)} leads buy most often` : "Where leads come from"}</h2>
      <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-overprint-light/30" aria-hidden />Leads</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-overprint-light" aria-hidden />Became orders</span>
      </p>
      <table className="mt-4 w-full text-sm tabular-nums">
        <thead className="sr-only"><tr><th>Source</th><th>Chart</th><th>Orders and leads</th><th>Revenue</th></tr></thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.source}>
              <th scope="row" className="w-20 py-1.5 text-left font-normal">{label(s.source)}</th>
              <td className="py-1.5" aria-hidden><span className="relative block h-5 rounded-r-sm bg-overprint-light/30" style={{ width: pct(s.leads, most) }}><span className="absolute inset-y-0 left-0 rounded-r-sm bg-overprint-light" style={{ width: pct(s.orders, s.leads) }} /></span></td>
              <td className="w-28 py-1.5 pl-3 text-right whitespace-nowrap"><strong className="font-semibold">{s.rate}%</strong> <span className="text-muted-foreground">{s.orders} of {s.leads}</span></td>
              <td className="w-20 py-1.5 text-right">{money(s.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const BAND = { hot: { fill: "bg-magenta", note: "60 and up" }, warm: { fill: "bg-yellow", note: "35 to 59" }, cold: { fill: "bg-chart-5/60", note: "Under 35" } };

/** Open leads by priority score, in steps of ten. */
export function Scores({ priorities, bands, openCount }: Pick<Analytics, "priorities" | "bands" | "openCount">) {
  const most = Math.max(1, ...priorities.map((p) => p.count));
  return (
    <section aria-labelledby="scores" className="rounded-lg border bg-card p-6">
      <h2 id="scores" className="text-xl">{bands[0].count} of {openCount} open leads are hot</h2>
      <p className="text-sm text-muted-foreground">Open leads by priority score, out of 100</p>
      <div className="mt-5 flex h-36 items-end gap-0.5" aria-hidden>
        {priorities.map((p) => (
          <div key={p.from} title={`Priority ${p.from} to ${p.from === 90 ? 100 : p.from + 9}: ${p.count} leads`} className="group flex h-full flex-1 flex-col items-center justify-end">
            <span className="mb-1 text-xs tabular-nums text-muted-foreground group-hover:text-foreground">{p.count || ""}</span>
            {/* The 30s hold both cold and warm leads, since warm starts at 35. */}
            <span className={`w-full rounded-t-sm ${p.from >= 60 ? BAND.hot.fill : p.from >= 40 ? BAND.warm.fill : p.from === 30 ? "bg-[linear-gradient(90deg,color-mix(in_oklab,var(--chart-5)_60%,transparent)_50%,var(--yellow)_50%)]" : BAND.cold.fill}`} style={{ height: `${(p.count / most) * 80}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5 border-t pt-1 text-center text-xs text-muted-foreground tabular-nums" aria-hidden>{priorities.map((p) => <span key={p.from} className="flex-1">{p.from}</span>)}</div>
      <dl className="mt-4 grid grid-cols-3 gap-4">
        {bands.map((b) => (
          <div key={b.band}>
            <dt className="flex items-center gap-1.5 text-sm"><span className={`size-2.5 rounded-sm ${BAND[b.band].fill}`} aria-hidden />{label(b.band)}</dt>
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
    <section aria-labelledby="returns" className="rounded-lg border bg-card p-6">
      <h2 id="returns" className="text-xl">{paid.length ? `${ahead} of ${paid.length} campaigns made money` : "Campaign results"}</h2>
      <p className="text-sm text-muted-foreground">Revenue from each campaign&rsquo;s leads, minus what it cost</p>
      {campaigns.length === 0 ? <p className="mt-4 text-sm">No campaigns have run yet. <Link href="/campaigns/new" className="font-medium text-primary underline-offset-4 hover:underline">Build one</Link></p> : (
        <ul className="mt-5 grid gap-4">
          {campaigns.map((c) => (
            <li key={c.id} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <Link href={`/campaigns/${c.id}`} className="truncate font-medium underline-offset-4 hover:underline">{c.name}</Link>
                <span className="shrink-0 font-semibold tabular-nums">{c.spend === 0 ? "No spend yet" : `${profit(c) >= 0 ? "+" : "−"}${money(Math.abs(profit(c)))}`}</span>
              </div>
              <div className="relative my-1.5 grid h-4 grid-cols-2" aria-hidden>
                <span className="flex justify-end">{profit(c) < 0 && <span className="h-full rounded-l-sm bg-magenta" style={{ width: pct(-profit(c), widest) }} />}</span>
                <span>{profit(c) > 0 && <span className="block h-full rounded-r-sm bg-cyan" style={{ width: pct(profit(c), widest) }} />}</span>
                <span className="absolute -inset-y-1 left-1/2 w-px bg-input" />
              </div>
              <p className="text-muted-foreground tabular-nums">{money(c.spend)} spent, {c.leads} leads, {c.orders} orders, {money(c.revenue)} revenue</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
