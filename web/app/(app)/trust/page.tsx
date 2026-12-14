import type { Metadata } from "next";
import { RecordedTag } from "@/components/app/recorded";
import { requireContext } from "@/lib/context";
import { ago } from "@/lib/format";
import { aiChecks, outcome } from "@/lib/services/trust";

export const metadata: Metadata = { title: "AI checks" };

const RULES = [
  ["Prices", "Every amount must be on your price list, or a list price times a quantity the lead gave."],
  ["Numbers", "Every number must be in the facts we gave the AI, counting the same thing. 7 days never proves 7 orders."],
  ["Promises", "No delivery times, discounts, free items or \"we'll get back to you\" that you haven't agreed to."],
  ["Claims", "No \"studies show\", no mention of tracking, no guessed gender, no link or blank left in."],
];

export default async function TrustPage() {
  const { db, business } = await requireContext();
  const { caught, types, recordings, recent } = await aiChecks(db, business);
  const most = Math.max(1, ...types.map((t) => t.count));
  return (
    <div className="grid grid-cols-1 gap-16">
      <header>
        <h1>{caught === 0 ? "Nothing has been sent back yet" : `Code sent back ${caught} AI ${caught === 1 ? "answer" : "answers"} before you saw ${caught === 1 ? "it" : "them"}`}</h1>
        <p className="mt-3 max-w-prose text-muted-foreground">
          AI can invent things that sound right. So ordinary code reads every answer first. If it finds a problem, it tells the AI what is wrong and asks again. An answer that never passes is never shown.
          {recordings > 0 && ` This count includes the ${recordings} answers recorded for this sample shop.`}
        </p>
      </header>

      {types.length > 0 && (
        <section aria-labelledby="caught">
          <h2 id="caught">What was caught</h2>
          <ul className="mt-5 grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-2">
            {types.map((t) => (
              <li key={t.type}>
                <div className="flex items-baseline justify-between gap-4"><h3 className="text-xl">{t.type}</h3><span className="text-xl font-bold tabular-nums">{t.count}</span></div>
                <div className="mt-2 h-2 rounded-sm bg-secondary" aria-hidden><div className="h-full rounded-sm bg-magenta" style={{ width: `${(t.count / most) * 100}%` }} /></div>
                <p className="mt-2 text-sm break-words text-muted-foreground"><span className="font-medium text-foreground">{t.example.task}:</span> {t.example.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="rules">
        <h2 id="rules">What code checks</h2>
        <dl className="mt-5 grid grid-cols-1 gap-x-12 gap-y-5 sm:grid-cols-2">
          {RULES.map(([name, text]) => <div key={name}><dt className="font-semibold">{name}</dt><dd className="mt-1 max-w-prose text-muted-foreground">{text}</dd></div>)}
        </dl>
        <p className="mt-6 max-w-prose text-muted-foreground">Code can&rsquo;t judge taste, or catch every vague claim. That&rsquo;s why nothing goes out until you approve it.</p>
      </section>

      <section aria-labelledby="log">
        <h2 id="log">Latest AI work</h2>
        {recent.length === 0 ? <p className="mt-3 max-w-prose text-muted-foreground">No AI has run here yet. Ask for a lead explanation, a follow-up or a campaign, and each answer is listed here.</p> : (
          <ul className="mt-3 divide-y">
            {recent.map((r) => (
              <li key={r.id} className="grid grid-cols-1 gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]">
                <p className="font-semibold">{r.task}</p>
                <div className="min-w-0">
                  {r.rejections.length === 0 ? <p>{outcome(r)}</p> : (
                    <details>
                      <summary className="w-fit cursor-pointer font-medium text-primary">{outcome(r)}</summary>
                      <ol className="mt-2 grid list-decimal gap-1.5 pl-5 text-sm">{r.rejections.map((x, i) => <li key={i} className="break-words">{x.reason}</li>)}</ol>
                    </details>
                  )}
                  <p className="mt-0.5 text-sm break-words text-muted-foreground">{r.model}, {(r.latency_ms / 1000).toFixed(1)} s, {r.attempts} {r.attempts === 1 ? "try" : "tries"} {r.provider === "recorded" && <RecordedTag className="ml-1" />}</p>
                </div>
                <p className="text-sm text-muted-foreground sm:text-right">{ago(r.created_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
