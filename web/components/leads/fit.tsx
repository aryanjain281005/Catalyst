import { strength } from "@/lib/scoring/own-model";
import type { OwnFit } from "@/lib/services/leads";

/** One line per fact. Bars share a scale, so two lists can be compared. */
export function FitBars({ facts, scale }: { facts: { text: string; impact: number }[]; scale: number }) {
  return (
    <ul className="mt-3 grid gap-4">
      {facts.map(({ text, impact }) => (
        <li key={text} className="text-sm">
          <div className="flex justify-between gap-3"><span>{text}</span><span className="shrink-0 text-muted-foreground tabular-nums">{impact > 0.004 ? "+" : impact < -0.004 ? "\u2212" : ""}{Math.abs(impact).toFixed(2)}</span></div>
          <div className="relative mt-1.5 h-4 bg-secondary" aria-hidden>
            <span className="absolute inset-y-0 left-1/2 z-1 w-0.5 -translate-x-1/2 bg-foreground" />
            <span className={`absolute inset-y-0 ${impact >= 0 ? "left-1/2 bg-cyan" : "right-1/2 bg-chart-5"}`} style={{ width: `${(Math.abs(impact) / scale) * 50}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const percent = (weight: number) => Math.round(weight * 100);
export const testScore = ({ cv_auc, cv_std }: { cv_auc: number; cv_std: number }) => `AUC ${cv_auc.toFixed(2)} ± ${cv_std.toFixed(2)}`;
export const VERDICT = {
  none: "No better than a coin toss, so it isn't used.",
  weak: "That is a weak signal, not far from a coin toss at 0.50. More closed leads will make it clearer.",
  useful: "That is a useful signal. A coin toss is 0.50 and perfect is 1.00.",
  strong: "That is a strong signal. A coin toss is 0.50 and perfect is 1.00.",
};

/** How much of the score comes from the public model, and how much from the shop's own results. */
export function FitMix({ publicFit, own }: { publicFit: number; own: Pick<OwnFit, "score" | "weight" | "n" | "cv_auc" | "cv_std"> }) {
  const mine = percent(own.weight);
  return (
    <div className="mt-4 text-sm">
      <div className="flex h-9 overflow-hidden rounded-md font-semibold" aria-hidden>
        <span className="flex items-center bg-cyan px-2.5 text-key" style={{ width: `${100 - mine}%` }}>{publicFit}</span>
        {mine > 0 && <span className="flex items-center justify-end bg-overprint px-2.5 text-white" style={{ width: `${mine}%` }}>{own.score}</span>}
      </div>
      <dl className="mt-1.5 flex justify-between gap-4">
        <div><dt className="font-semibold">Public model {100 - mine}%</dt><dd className="text-muted-foreground">says {publicFit}</dd></div>
        <div className="text-right"><dt className="font-semibold">Your results {mine}%</dt><dd className="text-muted-foreground">say {own.score}</dd></div>
      </dl>
      <p className="mt-2 text-muted-foreground">Trained on {own.n} closed leads, {testScore(own)}. {VERDICT[strength(own.cv_auc)]}</p>
    </div>
  );
}
