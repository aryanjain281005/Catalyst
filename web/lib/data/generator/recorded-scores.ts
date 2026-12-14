import type { Contribution, FitBasis, FitFeature, Lead } from "../types";
import recorded from "./scores.json";

export const FEATURES: FitFeature[] = ["visits", "time_on_site", "pages_per_visit", "do_not_email", "source"];
type Facts = Pick<Lead, "source" | "visits" | "time_on_site" | "pages_per_visit" | "do_not_email">;

export const basisOf = (l: Facts): FitBasis =>
  l.visits === null || l.time_on_site === null || l.pages_per_visit === null ? "source_only" : "website_and_source";

/** Without all the website numbers the model ignores the rest, so those leads share one key per source. */
export const factKey = (l: Facts) =>
  [l.source, ...(basisOf(l) === "source_only" ? ["-"] : [l.visits, l.time_on_site, l.pages_per_visit]), Number(l.do_not_email)].join("|");

/** Real model output saved by scripts/record-scores.ts, so demo mode works without Python. */
export function recordedScore(lead: Facts) {
  const row = (recorded.scores as Record<string, (number | null)[]>)[factKey(lead)];
  if (!row) return null;
  const contributions: Contribution[] = FEATURES.flatMap((feature, i) => (row[i + 1] === null ? [] : [{ feature, impact: row[i + 1]! }]))
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  return { fit_score: row[0]!, model_version: recorded.model_version, basis: basisOf(lead), contributions };
}
