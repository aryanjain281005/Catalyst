/**
 * How often a lead at one stage reaches the next, from the shop's own history.
 * Small shops have little history, so each rate is pulled toward a starting
 * estimate (Beta-binomial smoothing) and comes with a 90% range. All code, no AI.
 */
import { DAY_MS } from "@/lib/time";

/** A starting estimate, worth `weight` made-up past cases, until the shop has its own. */
export type Prior = { mean: number; weight: number };

/** Starting estimates. Change them here; the app says "starting estimate" while it leans on them. */
export const PRIORS = {
  enquiry: { mean: 0.2, weight: 10 },
  quote: { mean: 0.4, weight: 10 },
  advance: { mean: 0.85, weight: 10 },
  repeat: { mean: 0.25, weight: 10 },
} satisfies Record<string, Prior>;

/** Below this many past cases, a rate is labelled a starting estimate. */
export const OWN_FROM = 20;

export type Rate = { mean: number; low: number; high: number; n: number; successes: number; starting: boolean };

// Lanczos approximation of ln Γ(x), good to about 15 digits for x > 0.
const LANCZOS = [676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = 0.9999999999998099;
  const t = x + 7.5;
  LANCZOS.forEach((c, i) => (a += c / (x + i + 1)));
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

// Continued fraction for the incomplete beta function (Lentz's method).
function fraction(x: number, a: number, b: number) {
  const tiny = 1e-300;
  let c = 1, d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < tiny ? tiny : d);
  let h = d;
  for (let m = 1; m <= 300; m++) {
    for (const step of [(m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)), -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))]) {
      d = 1 + step * d; d = 1 / (Math.abs(d) < tiny ? tiny : d);
      c = 1 + step / c; c = Math.abs(c) < tiny ? tiny : c;
      h *= d * c;
    }
    if (Math.abs(d * c - 1) < 1e-14) break;
  }
  return h;
}

/** P(X ≤ x) for X ~ Beta(a, b). */
export function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (front * fraction(x, a, b)) / a : 1 - (front * fraction(1 - x, b, a)) / b;
}

/** The x with P(X ≤ x) = p, found by halving. */
export function betaQuantile(p: number, a: number, b: number): number {
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (betaCdf(mid, a, b) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** successes out of n, pulled toward the prior, with a 90% range. */
export function smoothedRate(successes: number, n: number, prior: Prior): Rate {
  if (!Number.isInteger(successes) || !Number.isInteger(n) || successes < 0 || successes > n) throw new Error(`Bad counts: ${successes} of ${n}`);
  const a = successes + prior.mean * prior.weight;
  const b = n - successes + (1 - prior.mean) * prior.weight;
  return { mean: a / (a + b), low: betaQuantile(0.05, a, b), high: betaQuantile(0.95, a, b), n, successes, starting: n < OWN_FROM };
}

/** The exact (Clopper-Pearson) 90% range for successes out of n. It always holds successes / n. */
export function exactRange(successes: number, n: number) {
  if (!Number.isInteger(successes) || !Number.isInteger(n) || n < 1 || successes < 0 || successes > n) throw new Error(`Bad counts: ${successes} of ${n}`);
  return {
    low: successes === 0 ? 0 : betaQuantile(0.05, successes, n - successes + 1),
    high: successes === n ? 1 : betaQuantile(0.95, successes + 1, n - successes),
  };
}

/** Something that started (an enquiry, a quote) and may have ended in a sale. `won` is null while it is still open. */
export type Outcome = { start: string; end: string | null; won: boolean | null; source?: string };

/** Day ranges a lead or quote is placed in, by how long it has waited. */
export const AGE_BINS = [0, 3, 7] as const;
export const binOf = (days: number) => AGE_BINS.findLast((d) => days >= d) ?? 0;

/**
 * Of the finished cases that were still open after `age` days, how many ended in a sale.
 * Cases still open are left out: their outcome isn't known yet.
 */
export function rateAfter(outcomes: Outcome[], age: number, prior: Prior): Rate {
  const reached = outcomes.filter((o) => o.won !== null && o.end && Date.parse(o.end) - Date.parse(o.start) >= age * DAY_MS);
  return smoothedRate(reached.filter((o) => o.won).length, reached.length, prior);
}

/** The rate for one source if it has enough cases of its own, otherwise for all sources. */
export function rateFor(outcomes: Outcome[], age: number, prior: Prior, source?: string): Rate & { scope: "source" | "all" } {
  if (source) {
    const own = rateAfter(outcomes.filter((o) => o.source === source), age, prior);
    if (!own.starting) return { ...own, scope: "source" };
  }
  return { ...rateAfter(outcomes, age, prior), scope: "all" };
}

/** The middle value, or null for none. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}
