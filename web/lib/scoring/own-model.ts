import type { BuyerType, Lead, LeadSource } from "@/lib/data/types";
import { DAY_MS } from "@/lib/time";

/**
 * A small model of who buys from this one shop, trained on its own won and lost leads.
 * L2-regularised logistic regression by gradient descent, with only facts known when
 * a lead first gets in touch. The public model is blended in, so a young shop isn't
 * at the mercy of forty leads.
 */

/** Fewer closed leads than this say nothing reliable. */
export const MIN_CLOSED = 30;
/** Each outcome must appear in every one of the five test rounds. */
export const MIN_EACH = 5;
const FOLDS = 5;
/** With this many closed leads, the shop's own results count as much as the public model. */
const HALF_WAY = 50;

export const OWN_FEATURES = ["source", "interest", "value", "buyer", "asked_price"] as const;
export type OwnFeature = (typeof OWN_FEATURES)[number];

/** What the shop knew about a lead on the first day. */
export type FirstFacts = { source: LeadSource; interest: string; est_value: number; buyer_type: BuyerType | null; asked_price: boolean };
export type Example = FirstFacts & { won: boolean };

export type Coefficients = {
  intercept: number;
  /** Keys look like "source:referral". Zero is the shop's average lead. */
  weights: Record<string, number>;
  /** Order values that split the shop's leads into three equal groups. */
  cuts: [number, number];
  products: string[];
};
export type OwnContribution = { feature: OwnFeature; level: string; impact: number };

const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).map((w) => w.replace(/s$/, "")));
/** The product a lead's own words point to, or "other" when none or several fit. */
export function productOf(interest: string, products: string[]): string {
  const text = interest.trim().toLowerCase();
  if (!text) return "none";
  const named = products.find((p) => text.includes(p.toLowerCase()));
  if (named) return named;
  const said = words(text);
  const shared = products.map((p) => [...words(p)].filter((w) => said.has(w)).length);
  const best = Math.max(0, ...shared);
  return best > 0 && shared.filter((s) => s === best).length === 1 ? products[shared.indexOf(best)] : "other";
}

export const firstFacts = (lead: Lead, activities: { type: string; occurred_at: string }[]): FirstFacts => ({
  source: lead.source, interest: lead.interest, est_value: lead.est_value, buyer_type: lead.buyer_type,
  // Asked for a quote within a day of getting in touch.
  asked_price: activities.some((a) => a.type === "quote_requested" && Date.parse(a.occurred_at) - Date.parse(lead.created_at) <= DAY_MS),
});

function levels(f: FirstFacts, { cuts, products }: Pick<Coefficients, "cuts" | "products">): Record<OwnFeature, string> {
  return {
    source: f.source,
    interest: productOf(f.interest, products),
    value: f.est_value <= 0 ? "none" : f.est_value <= cuts[0] ? "low" : f.est_value <= cuts[1] ? "middle" : "high",
    buyer: f.buyer_type ?? "none",
    asked_price: f.asked_price ? "yes" : "no",
  };
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function train(examples: Example[], products: string[], penalty = 1): Coefficients {
  const values = examples.map((e) => e.est_value).filter((v) => v > 0).sort((a, b) => a - b);
  const at = (share: number) => values[Math.min(values.length - 1, Math.floor(values.length * share))] ?? 0;
  const scheme = { cuts: [at(1 / 3), at(2 / 3)] as [number, number], products };
  const rows = examples.map((e) => Object.entries(levels(e, scheme)).map(([k, v]) => `${k}:${v}`));
  const keys = [...new Set(rows.flat())];
  const index = new Map(keys.map((k, i) => [k, i]));
  const x = rows.map((r) => r.map((k) => index.get(k)!));
  const n = examples.length;

  let intercept = 0;
  const w = new Float64Array(keys.length);
  // The loss curves at most this much, so this step never overshoots.
  const step = 1 / ((OWN_FEATURES.length + 1) / 4 + penalty / n);
  for (let round = 0; round < 20_000; round++) {
    const slope = new Float64Array(keys.length);
    let slope0 = 0;
    for (let i = 0; i < n; i++) {
      const error = sigmoid(x[i].reduce((z, j) => z + w[j], intercept)) - (examples[i].won ? 1 : 0);
      slope0 += error / n;
      for (const j of x[i]) slope[j] += error / n;
    }
    let largest = Math.abs(slope0);
    for (let j = 0; j < w.length; j++) {
      slope[j] += (penalty * w[j]) / n;
      largest = Math.max(largest, Math.abs(slope[j]));
      w[j] -= step * slope[j];
    }
    intercept -= step * slope0;
    if (largest < 1e-7) break;
  }

  // Measure each group from the average lead. The sum stays the same, and a bar then reads as "better or worse than usual".
  const weights: Record<string, number> = {};
  for (const feature of OWN_FEATURES) {
    const own = keys.filter((k) => k.startsWith(`${feature}:`));
    const average = own.reduce((sum, k) => sum + w[index.get(k)!] * (rows.filter((r) => r.includes(k)).length / n), 0);
    intercept += average;
    for (const k of own) weights[k] = w[index.get(k)!] - average;
  }
  return { intercept, weights, ...scheme };
}

/** Chance of buying from 0 to 1, with parts that add up to it exactly in log-odds. Something never seen before counts as average. */
export function predict(model: Coefficients, facts: FirstFacts) {
  const contributions: OwnContribution[] = Object.entries(levels(facts, model)).map(([feature, level]) => ({
    feature: feature as OwnFeature, level, impact: model.weights[`${feature}:${level}`] ?? 0,
  }));
  const chance = sigmoid(contributions.reduce((z, c) => z + c.impact, model.intercept));
  return { chance, contributions: contributions.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact)) };
}

/** How often a lead that bought ranks above one that didn't. 0.5 is a coin toss. */
export function auc(results: { score: number; won: boolean }[]): number {
  const won = results.filter((r) => r.won);
  const lost = results.filter((r) => !r.won);
  if (won.length === 0 || lost.length === 0) return 0.5;
  const points = won.reduce((sum, w) => sum + lost.reduce((s, l) => s + (w.score > l.score ? 1 : w.score === l.score ? 0.5 : 0), 0), 0);
  return points / (won.length * lost.length);
}

/** Trains on four fifths, tests on the fifth it never saw, five times over. Examples must come in an order unrelated to the outcome. */
export function crossValidate(examples: Example[], products: string[]): { auc: number; std: number } {
  const fold = new Map<Example, number>();
  for (const won of [true, false]) examples.filter((e) => e.won === won).forEach((e, i) => fold.set(e, i % FOLDS));
  const rounds = Array.from({ length: FOLDS }, (_, f) => {
    const model = train(examples.filter((e) => fold.get(e) !== f), products);
    return auc(examples.filter((e) => fold.get(e) === f).map((e) => ({ won: e.won, score: predict(model, e).chance })));
  });
  const mean = rounds.reduce((a, b) => a + b, 0) / FOLDS;
  return { auc: mean, std: Math.sqrt(rounds.reduce((s, r) => s + (r - mean) ** 2, 0) / FOLDS) };
}

/** How much the shop's own results count, from 0 to 1. Nothing at all when they can't beat a coin toss. */
export const ownWeight = ({ n, cv_auc }: { n: number; cv_auc: number }) => (cv_auc > 0.5 ? n / (n + HALF_WAY) : 0);

/** An honest word for the test score. With so few leads, anything close to 0.5 may be luck. */
export const strength = (cv_auc: number) => (cv_auc <= 0.5 ? "none" : cv_auc < 0.6 ? "weak" : cv_auc < 0.75 ? "useful" : "strong");

export const blend = (publicFit: number, ownFit: number, weight: number) => Math.round(weight * ownFit + (1 - weight) * publicFit);
