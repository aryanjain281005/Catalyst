import { FitBars, testScore, VERDICT } from "@/components/leads/fit";
import { RetrainButton } from "@/components/app/retrain-button";
import { ago, label } from "@/lib/format";
import { describeOwn } from "@/lib/scoring/describe";
import { MIN_CLOSED, strength, type OwnFeature } from "@/lib/scoring/own-model";
import type { fitOverview } from "@/lib/services/fit-model";

/** Fit starts from a public dataset and leans more on the shop's own won and lost leads as they add up. */
export function FitLearning({ overview, sample }: { overview: Awaited<ReturnType<typeof fitOverview>>; sample: boolean }) {
  const { model, weight, closed, won, sources } = overview;
  const ready = closed >= MIN_CLOSED;
  const learned = Object.entries(model?.coefficients.weights ?? {})
    .map(([key, impact]) => ({ key, text: describeOwn({ feature: key.split(":")[0] as OwnFeature, level: key.slice(key.indexOf(":") + 1) }), impact }))
    .filter(({ key }) => !key.endsWith(":none")).sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact)).slice(0, 6).sort((a, b) => b.impact - a.impact);
  const mine = Math.round(weight * 100);
  return (
    <section aria-labelledby="learning" id="fit-model">
      <h2 id="learning" className="text-3xl">{model ? `Fit is ${mine}% your own results` : "Teach Fit who buys from you"}</h2>
      <p className="mt-2 max-w-prose text-muted-foreground">
        Fit starts from a public dataset of leads. It can also learn from your own won and lost leads. The more you close, the more your results count.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <RetrainButton again={model !== null} disabled={!ready} />
        <p className="text-sm">
          {closed} closed leads, {won} won and {closed - won} lost.{" "}
          {!ready ? `This needs at least ${MIN_CLOSED}.` : model && model.n !== closed ? `${Math.abs(closed - model.n)} changed since the last training.` : ""}
        </p>
      </div>
      {model && (
        <>
          <p className="mt-5 max-w-prose text-sm">
            <strong>{testScore(model)}.</strong> Trained {ago(model.created_at)} on {model.n} leads. The test asks how often a lead that bought ranks above one that didn&rsquo;t, five times, always on leads the model had not seen. {VERDICT[strength(model.cv_auc)]}
            {sample && " This is sample data, so the score describes invented customers, not a real print shop."}
          </p>
          <div className="mt-8 grid gap-10 lg:grid-cols-2">
            <div>
              <h3>What your results say</h3>
              <FitBars scale={Math.max(0.01, ...learned.map((l) => Math.abs(l.impact)))} facts={learned} />
              <p className="mt-3 text-xs text-muted-foreground">Bars to the right buy more often than your average lead, bars to the left less often.</p>
            </div>
            <div>
              <h3>What it changed</h3>
              <table className="mt-3 w-full text-sm tabular-nums">
                <caption className="mb-2 text-left text-muted-foreground">Average Fit of open leads</caption>
                <thead><tr className="border-b text-left"><th className="py-1.5 font-medium">Source</th><th className="text-right font-medium">Public only</th><th className="text-right font-medium">With yours</th><th className="text-right font-medium">Change</th></tr></thead>
                <tbody className="divide-y">
                  {sources.map((s) => (
                    <tr key={s.source}><td className="py-2">{label(s.source)}</td><td className="text-right">{s.before}</td><td className="text-right font-semibold">{s.after}</td><td className="text-right">{s.after === s.before ? "0" : `${s.after > s.before ? "+" : "\u2212"}${Math.abs(s.after - s.before)}`}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
