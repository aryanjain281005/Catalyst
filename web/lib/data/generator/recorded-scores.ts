import type { Contribution, FitFeature, Lead } from "../types";
import recorded from "./scores.json";

export const FEATURES: FitFeature[] = ["visits", "time_on_site", "pages_per_visit", "do_not_email", "source"];
type Facts = Pick<Lead, "source" | "visits" | "time_on_site" | "pages_per_visit" | "do_not_email">;

export const factKey = (l: Facts) => [l.source, l.visits, l.time_on_site, l.pages_per_visit, Number(l.do_not_email)].join("|");

/** Real model output saved by scripts/record-scores.ts, so demo mode works without Python. */
export function recordedScore(lead: Facts) {
  const row = (recorded.scores as Record<string, number[]>)[factKey(lead)];
  if (!row) return null;
  const [fit_score, ...impacts] = row;
  const contributions: Contribution[] = FEATURES.map((feature, i) => ({ feature, impact: impacts[i] }))
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  return { fit_score, model_version: recorded.model_version, contributions };
}
