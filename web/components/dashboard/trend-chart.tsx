"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { day as shortDay, money } from "@/lib/format";

type Day = { day: string; leads: number; revenue: number };
const MEASURES = {
  leads: { name: "New leads", format: (n: number) => `${n} ${n === 1 ? "lead" : "leads"}`, tick: (n: number) => String(n) },
  revenue: { name: "Revenue", format: money, tick: (n: number) => (n >= 1000 ? `₹${n / 1000}k` : `₹${n}`) },
} as const;

/** One measure at a time, so there is never a second scale to misread. */
export function TrendChart({ daily, className = "" }: { daily: Day[]; className?: string }) {
  const [measure, setMeasure] = useState<keyof typeof MEASURES>("leads");
  const { format, tick } = MEASURES[measure];
  const total = daily.reduce((t, d) => t + d[measure], 0);
  return (
    <section aria-labelledby="trend" className={`sheet p-5 sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="trend" className="text-3xl">{format(total)} in 30 days</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">{measure === "leads" ? "New leads by the day they arrived" : "Order value by the day each lead was won"}</p>
        </div>
        <div role="group" aria-label="Measure" className="flex rounded-lg bg-secondary p-1">
          {(Object.keys(MEASURES) as (keyof typeof MEASURES)[]).map((m) => (
            <button key={m} type="button" aria-pressed={m === measure} onClick={() => setMeasure(m)}
              className="h-9 rounded-md px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-key aria-pressed:text-white">{MEASURES[m].name}</button>
          ))}
        </div>
      </div>
      <div className="mt-6 h-64" aria-hidden>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 256 }}>
          <BarChart data={daily} margin={{ top: 4, right: 14, bottom: 0, left: 0 }} barCategoryGap={2} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="day" tickFormatter={shortDay} interval={6} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
            <YAxis tickFormatter={tick} allowDecimals={false} width={44} tickCount={4} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
            <Tooltip cursor={{ fill: "var(--secondary)" }} isAnimationActive={false} content={({ active, payload }) => {
              const d = payload?.[0]?.payload as Day | undefined;
              return active && d ? <div className="rounded-md bg-key px-3 py-2 text-sm text-white"><p className="font-semibold tabular-nums">{format(d[measure])}</p><p className="text-white/75">{shortDay(d.day)}</p></div> : null;
            }} />
            <Bar dataKey={measure} fill="var(--overprint)" maxBarSize={26} activeBar={{ fill: "var(--magenta)" }} isAnimationActive animationDuration={450} animationEasing="ease-out" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium text-primary">See the numbers</summary>
        <div className="mt-3 max-h-64 overflow-y-auto">
          <table className="w-full tabular-nums">
            <thead className="sticky top-0 bg-tint text-left text-muted-foreground"><tr><th className="py-1 font-medium">Day</th><th className="py-1 text-right font-medium">New leads</th><th className="py-1 text-right font-medium">Revenue</th></tr></thead>
            <tbody className="divide-y">{daily.toReversed().map((d) => <tr key={d.day}><td className="py-1.5">{shortDay(d.day)}</td><td className="text-right">{d.leads}</td><td className="text-right">{money(d.revenue)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
