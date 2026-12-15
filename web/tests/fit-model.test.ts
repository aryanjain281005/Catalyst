import { beforeEach, describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import { auc, blend, crossValidate, ownWeight, predict, productOf, train, type Example } from "@/lib/scoring/own-model";
import { fitOverview, retrain } from "@/lib/services/fit-model";
import { getLead, leadFacts, listLeads } from "@/lib/services/leads";

const example = (source: Example["source"], won: boolean, extra: Partial<Example> = {}): Example =>
  ({ source, won, interest: "", est_value: 0, buyer_type: null, asked_price: false, ...extra });
const times = (n: number, make: (i: number) => Example) => Array.from({ length: n }, (_, i) => make(i));
const logit = (p: number) => Math.log(p / (1 - p));

describe("the model of a shop's own results", () => {
  it("finds the known answer when only one thing matters", () => {
    // Referrals buy 80% of the time, Instagram 20%. With almost no penalty the model must give exactly those chances.
    const rows = [...times(50, (i) => example("referral", i % 5 !== 0)), ...times(50, (i) => example("instagram", i % 5 === 0))];
    const model = train(rows, [], 1e-4);
    expect(predict(model, example("referral", true)).chance).toBeCloseTo(0.8, 3);
    expect(predict(model, example("instagram", true)).chance).toBeCloseTo(0.2, 3);
    expect(model.weights["source:referral"]).toBeCloseTo(logit(0.8), 2);
    expect(model.weights["source:referral"]).toBeCloseTo(-model.weights["source:instagram"], 6);
    for (const key of ["interest:none", "value:none", "buyer:none", "asked_price:no"]) expect(model.weights[key]).toBeCloseTo(0, 6);
  });

  it("is pulled towards the average by the penalty, more so with fewer leads", () => {
    const weight = (n: number) => train([...times(n, () => example("referral", true)), ...times(n, () => example("instagram", false))], []).weights["source:referral"];
    expect(weight(5)).toBeGreaterThan(0);
    expect(weight(50)).toBeGreaterThan(weight(5));
  });

  it("explains a score with parts that add up exactly, and calls anything new average", () => {
    const model = train([...times(20, (i) => example("referral", i % 4 !== 0, { est_value: i * 100, buyer_type: "business" })), ...times(20, (i) => example("google", i % 4 === 0, { est_value: i * 70 }))], ["Framed poster"]);
    const { chance, contributions } = predict(model, example("whatsapp", true, { est_value: 900, interest: "framed" }));
    expect(contributions).toHaveLength(5);
    expect(contributions.reduce((z, c) => z + c.impact, model.intercept)).toBeCloseTo(logit(chance), 9);
    expect(contributions.find((c) => c.feature === "source")!.impact).toBe(0);
  });

  it("measures ranking, not luck", () => {
    expect(auc([{ score: 3, won: true }, { score: 2, won: false }, { score: 1, won: false }])).toBe(1);
    expect(auc([{ score: 1, won: true }, { score: 2, won: true }, { score: 1, won: false }, { score: 2, won: false }])).toBe(0.5);
    const perfect = [...times(20, () => example("referral", true)), ...times(20, () => example("instagram", false))];
    expect(crossValidate(perfect, [])).toEqual({ auc: 1, std: 0 });
    // Here the source says nothing about the outcome, so a model tested on leads it has seen would be the only one to look good.
    expect(crossValidate(times(60, (i) => example("website", i % 2 === 0)), []).auc).toBe(0.5);
  });

  it("counts for more as the shop closes more leads, and for nothing when it can't beat a coin toss", () => {
    expect(ownWeight({ n: 50, cv_auc: 0.7 })).toBe(0.5);
    expect(ownWeight({ n: 450, cv_auc: 0.7 })).toBe(0.9);
    expect(ownWeight({ n: 450, cv_auc: 0.5 })).toBe(0);
    expect(blend(40, 80, 0.5)).toBe(60);
  });

  it.each([["Framed posters for my cafe", "Framed poster"], ["a3 please", "Custom A3 poster"], ["poster", "other"], ["mug", "other"], ["  ", "none"]])("reads %j as %s", (interest, product) =>
    expect(productOf(interest, ["Custom A3 poster", "Custom A2 poster", "Framed poster"])).toBe(product));
});

describe("learning from the sample business", () => {
  const now = new Date("2026-12-14T06:30:00Z");
  let db: Db;
  let business: Business;
  beforeEach(async () => {
    const store = demoBusinessStore(createDemoStore(now));
    business = (await store.find())!;
    db = store.db(business.id);
  });

  it("ranks Instagram leads lower than before, and says why", async () => {
    const before = await fitOverview(db, now);
    expect(before).toMatchObject({ model: null, weight: 0, closed: 51, won: 27 });
    expect(before.sources.every((s) => s.before === s.after)).toBe(true);
    const model = await retrain(db, business);
    expect(model).toMatchObject({ version: 1, n: 51, won: 27 });
    const after = await fitOverview(db, now);
    const change = (source: string) => { const s = after.sources.find((x) => x.source === source)!; return s.after - s.before; };
    expect(after.weight).toBeCloseTo(51 / 101);
    expect(model.coefficients.weights["source:instagram"]).toBeLessThan(0);
    expect(model.coefficients.weights["source:referral"]).toBeGreaterThan(0);
    // Instagram gains nothing while the shop's other leads do, and single Instagram leads move a lot.
    expect(change("instagram")).toBeLessThan(change("website") - 10);
    const lead = (await listLeads(db, now)).find((l) => l.source === "instagram" && l.fit! <= l.public_fit! - 10)!;
    const detail = (await getLead(db, lead.id, now))!;
    expect(lead.fit).toBe(blend(lead.public_fit!, detail.own!.score, detail.own!.weight));
    expect(detail.own!.contributions.find((c) => c.feature === "source")!.impact).toBeLessThan(0);
    expect(JSON.stringify(leadFacts(detail, now).what_this_shops_own_results_say)).toContain("Instagram");
    expect((await retrain(db, business)).version).toBe(2);
  });

  it("forgets explanations written about the old scores", async () => {
    const [score] = await db.list("lead_scores", { limit: 1 });
    await db.update("lead_scores", score.id, { reason: "Because", next_best_action: "Call", recorded: true });
    await retrain(db, business);
    expect(await db.get("lead_scores", score.id)).toMatchObject({ reason: null, next_best_action: null, recorded: false, fit_score: score.fit_score });
  });

  it("refuses with too few closed leads, or only one kind of outcome", async () => {
    for (const l of await db.list("leads", { eq: { status: "lost" } })) await db.update("leads", l.id, { status: "won" });
    await expect(retrain(db, business)).rejects.toThrow(/at least 5 of each/);
    for (const l of (await db.list("leads", { eq: { status: "won" } })).slice(20)) await db.update("leads", l.id, { status: "new" });
    await expect(retrain(db, business)).rejects.toThrow(/You have 20 won or lost leads/);
  });
});
