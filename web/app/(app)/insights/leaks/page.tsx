import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { requireContext } from "@/lib/context";
import { count, label, lostReason, money } from "@/lib/format";
import type { LostReason } from "@/lib/data/types";
import { MIN_N, type Metric, type Row } from "@/lib/metrics";
import { leakReport } from "@/lib/services/leaks";

export const metadata: Metadata = { title: "Money leaks" };

const SHOWN = 8;
const pct = (r: number) => `${Math.round(r * 100)}%`;

/** One bar per row that has a rate. Rows under MIN_N show their count and no bar. */
function Rates({ id, title, metric, name }: { id: string; title: string; metric: Metric; name: (r: Row) => string }) {
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2 id={id}>{title}</h2>
      <p className="max-w-prose text-sm text-muted-foreground">{metric.definition} {metric.n} cases.</p>
      <ul className="grid gap-2">
        {metric.breakdown.map((r) => (
          <li key={r.key} className="grid grid-cols-[9rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1 sm:grid-cols-[12rem_minmax(0,1fr)_9rem]">
            <span className="font-semibold">{name(r)}</span>
            {r.rate === null
              ? <span className="text-sm text-muted-foreground">Not enough data: fewer than {MIN_N} cases</span>
              : <span className="flex items-center gap-3"><span className="h-2 rounded-r bg-key" style={{ width: `${Math.max(r.rate * 100, 1)}%` }} aria-hidden /><span className="figure text-lg tabular-nums">{pct(r.rate)}</span></span>}
            <span className="text-sm text-muted-foreground tabular-nums max-sm:col-start-2">{r.hits} of {r.n}{r.rupees !== undefined ? `, ${money(r.rupees)}` : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function LeaksPage() {
  const { db } = await requireContext();
  const { leaks, reply, sources, reasons } = await leakReport(db);
  return (
    <div className="grid gap-12">
      <header>
        <h1>Money leaks</h1>
        <p className="mt-3 max-w-prose text-lg text-muted-foreground">
          Where the shop is losing money, largest first, counted from your own records. Each one says what it counts, which leads, quotes or orders are behind it, and one thing to do.
        </p>
      </header>

      {leaks.length === 0 ? <p className="text-muted-foreground">Nothing found yet. Leaks show once there are quotes, orders or closed leads to count.</p> : (
        <ol className="grid gap-6">
          {leaks.map((l, i) => (
            <li key={l.key} className="sheet grid gap-4 p-5 sm:p-7">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 className="text-2xl"><span className="text-muted-foreground tabular-nums">{i + 1}. </span>{l.title}</h2>
                <p className="figure text-5xl tabular-nums">{money(l.rupees)}</p>
              </div>
              <p className="max-w-prose text-muted-foreground">{l.definition} Out of {count(l.n, "case")}, {count(l.rows.length, l.noun)} {l.rows.length === 1 ? "counts" : "count"} here.</p>
              <details>
                <summary className="w-fit cursor-pointer font-semibold">The {count(l.rows.length, l.noun)} behind it</summary>
                <ul className="mt-3 grid gap-2">
                  {l.rows.slice(0, SHOWN).map((r) => (
                    <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-b pb-2 sm:grid-cols-[14rem_minmax(0,1fr)_auto]">
                      <Link href={r.href} className="truncate font-semibold underline-offset-4 hover:underline">{r.name}</Link>
                      <span className="text-sm text-muted-foreground max-sm:order-last max-sm:col-span-2">{r.note}</span>
                      <span className="font-semibold tabular-nums">{money(r.rupees)}</span>
                    </li>
                  ))}
                </ul>
                {l.rows.length > SHOWN && <p className="mt-2 text-sm text-muted-foreground">And {l.rows.length - SHOWN} more, worth {money(l.rows.slice(SHOWN).reduce((t, r) => t + r.rupees, 0))}.</p>}
              </details>
              <Link href={l.fix.href} className={`${buttonVariants()} w-fit`}>{l.fix.label}</Link>
            </li>
          ))}
        </ol>
      )}

      <Rates id="reply" title="Orders by first-reply time" metric={reply} name={(r) => (r.key === "never" ? "Never replied to" : r.key[0].toUpperCase() + r.key.slice(1))} />
      <Rates id="reasons" title="Why leads were lost" metric={reasons} name={(r) => (r.key === "not recorded" ? "Not recorded" : lostReason(r.key as LostReason))} />
      <Rates id="sources" title="Orders by lead source" metric={sources} name={(r) => label(r.key)} />
    </div>
  );
}
