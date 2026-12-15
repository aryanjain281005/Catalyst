import { describe, expect, it } from "vitest";
import { betaCdf, betaQuantile, binOf, exactRange, median, rateAfter, rateFor, smoothedRate, type Outcome } from "@/lib/scoring/stage-rates";

const day = (n: number) => new Date(Date.UTC(2026, 11, 1) + n * 86_400_000).toISOString();

describe("the Beta distribution", () => {
  it("matches values worked out by hand", () => {
    // Beta(1,1) is uniform: P(X ≤ x) = x.
    expect(betaCdf(0.3, 1, 1)).toBeCloseTo(0.3, 10);
    // Beta(2,1) has P(X ≤ x) = x², so its 5% and 95% points are √0.05 and √0.95.
    expect(betaCdf(0.5, 2, 1)).toBeCloseTo(0.25, 10);
    expect(betaQuantile(0.05, 2, 1)).toBeCloseTo(Math.sqrt(0.05), 8);
    expect(betaQuantile(0.95, 2, 1)).toBeCloseTo(Math.sqrt(0.95), 8);
    // Beta(1,3) has P(X ≤ x) = 1 − (1 − x)³.
    expect(betaCdf(0.2, 1, 3)).toBeCloseTo(1 - 0.8 ** 3, 10);
    // Beta(2,2) has P(X ≤ x) = 3x² − 2x³.
    expect(betaCdf(0.25, 2, 2)).toBeCloseTo(3 * 0.0625 - 2 * 0.015625, 10);
    // Symmetric shapes put half below the middle, even with large counts.
    expect(betaCdf(0.5, 40, 40)).toBeCloseTo(0.5, 10);
  });
});

describe("smoothed rates", () => {
  it("adds the starting estimate as made-up past cases", () => {
    // 3 of 10, with a 0.4 prior worth 10 cases: (3 + 4) / (10 + 10) = 0.35.
    const r = smoothedRate(3, 10, { mean: 0.4, weight: 10 });
    expect(r.mean).toBeCloseTo(0.35, 12);
    // That is Beta(7, 13). Its 90% range holds the mean and stays inside 0..1.
    expect(r.low).toBeCloseTo(betaQuantile(0.05, 7, 13), 12);
    expect(r.low).toBeLessThan(0.35);
    expect(r.high).toBeGreaterThan(0.35);
    expect(r.starting).toBe(true);
  });
  it("with no history, gives the starting estimate itself", () => {
    expect(smoothedRate(0, 0, { mean: 0.2, weight: 10 }).mean).toBeCloseTo(0.2, 12);
  });
  it("lets the shop's own history win as it grows, and narrows the range", () => {
    const few = smoothedRate(8, 10, { mean: 0.2, weight: 10 });
    const many = smoothedRate(160, 200, { mean: 0.2, weight: 10 });
    expect(few.mean).toBeCloseTo(0.5, 12); // (8 + 2) / 20
    expect(many.mean).toBeCloseTo(162 / 210, 12);
    expect(many.starting).toBe(false);
    expect(many.high - many.low).toBeLessThan(few.high - few.low);
  });
  it("refuses impossible counts", () => {
    expect(() => smoothedRate(5, 3, { mean: 0.2, weight: 10 })).toThrow();
    expect(() => smoothedRate(1.5, 3, { mean: 0.2, weight: 10 })).toThrow();
  });
});

describe("exact ranges", () => {
  it("match values worked out by hand", () => {
    // 0 of n: the top is 1 − 0.05^(1/n). For n = 10 that is 0.2589.
    expect(exactRange(0, 10)).toEqual({ low: 0, high: expect.closeTo(1 - 0.05 ** (1 / 10), 8) });
    // n of n: the bottom is 0.05^(1/n).
    expect(exactRange(10, 10)).toEqual({ low: expect.closeTo(0.05 ** (1 / 10), 8), high: 1 });
    // 1 of 2: the bottom solves 1 − (1 − p)² = 0.05, so p = 1 − √0.95.
    expect(exactRange(1, 2).low).toBeCloseTo(1 - Math.sqrt(0.95), 8);
    expect(exactRange(1, 2).high).toBeCloseTo(Math.sqrt(0.95), 8);
  });
});

describe("rates by how long something has waited", () => {
  const outcomes: Outcome[] = [
    { start: day(0), end: day(1), won: true, source: "whatsapp" },
    { start: day(0), end: day(2), won: false, source: "whatsapp" },
    { start: day(0), end: day(5), won: true, source: "instagram" },
    { start: day(0), end: day(9), won: false, source: "instagram" },
    { start: day(0), end: day(10), won: false, source: "website" },
    { start: day(0), end: null, won: null, source: "website" },
  ];
  it("counts only finished cases still open at that age", () => {
    const prior = { mean: 0.5, weight: 0 };
    expect(rateAfter(outcomes, 0, { mean: 0.5, weight: 2 })).toMatchObject({ n: 5, successes: 2 });
    // After 3 days only the last three finished ones were still open; one of them was won.
    expect(rateAfter(outcomes, 3, { ...prior, weight: 2 })).toMatchObject({ n: 3, successes: 1 });
    expect(rateAfter(outcomes, 7, { ...prior, weight: 2 })).toMatchObject({ n: 2, successes: 0 });
  });
  it("uses one source's own rate only once it has enough cases", () => {
    expect(rateFor(outcomes, 0, { mean: 0.3, weight: 10 }, "whatsapp").scope).toBe("all");
    const many = Array.from({ length: 24 }, (_, i): Outcome => ({ start: day(0), end: day(1), won: i < 18, source: "whatsapp" }));
    const r = rateFor([...outcomes, ...many], 0, { mean: 0.3, weight: 10 }, "whatsapp");
    expect(r).toMatchObject({ scope: "source", n: 26, successes: 19 });
  });
  it("places ages in bins", () => {
    expect([0, 2.9, 3, 6.5, 7, 40].map(binOf)).toEqual([0, 0, 3, 3, 7, 7]);
  });
  it("finds the middle value", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 10])).toBe(3); // (2 + 3) / 2 rounded
  });
});
