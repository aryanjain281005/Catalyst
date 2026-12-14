import { beforeEach, describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import { listSegments } from "@/lib/services/campaigns";
import { listLeads } from "@/lib/services/leads";
import { createSegment, deleteSegment, editSegment, leadMix, listRules, rulesSchema, saveRules, segmentSchema } from "@/lib/services/settings";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
});

describe("engagement points", () => {
  it("change scores at once, and clear explanations of the old ones", async () => {
    const before = await listLeads(db, now);
    const [score] = await db.list("lead_scores", { limit: 1 });
    await db.update("lead_scores", score.id, { reason: "High engagement" });
    const rules = (await listRules(db)).map((r) => ({ ...r, active: r.event_type === "reply_received", points: 100 }));
    const { changed, moved } = await saveRules(db, { rules }, now);
    expect(changed).toBe(5);
    const after = await listLeads(db, now);
    const band = new Map(before.map((l) => [l.id, l.band]));
    expect(moved).toBe(after.filter((l) => l.status !== "won" && l.status !== "lost" && l.band !== band.get(l.id)).length);
    expect(moved).toBeGreaterThan(0);
    const replied = new Set((await db.list("lead_activities", { eq: { type: "reply_received" } })).map((a) => a.lead_id));
    expect(after.filter((l) => l.engagement > 0).every((l) => replied.has(l.id))).toBe(true);
    expect(await db.get("lead_scores", score.id)).toMatchObject({ reason: null });
    expect(await listRules(db)).toEqual(rules);
  });

  it("leave everything alone when nothing changed", async () => {
    const [score] = await db.list("lead_scores", { limit: 1 });
    await db.update("lead_scores", score.id, { reason: "Kept" });
    expect(await saveRules(db, { rules: await listRules(db) }, now)).toEqual({ changed: 0, moved: 0 });
    expect(await db.get("lead_scores", score.id)).toMatchObject({ reason: "Kept" });
  });

  it("refuse numbers that make no sense", async () => {
    const [rule, ...rest] = await listRules(db);
    for (const bad of [{ points: 0 }, { points: 2.5 }, { points: Number.NaN }, { half_life_days: 0 }, { daily_cap: -1 }, { event_type: "opted_out" }]) expect(rulesSchema.safeParse({ rules: [{ ...rule, ...bad }, ...rest] }).success).toBe(false);
    expect(rulesSchema.safeParse({ rules: [rule, rule] }).success).toBe(false);
  });
});

describe("groups of leads", () => {
  const group = (name: string, filter = {}) => segmentSchema.parse({ name, filter });

  it("can be made, changed and deleted, and the count on the form matches", async () => {
    const made = await createSegment(db, group("Cafes", { source: ["instagram", "google"], status: ["new"] }));
    const count = async () => (await listSegments(db)).find((s) => s.id === made.id)!.count;
    const { mix } = await leadMix(db, business);
    const shown = mix.filter((m) => ["instagram", "google"].includes(m.source) && m.status === "new").reduce((n, m) => n + m.count, 0);
    expect(shown).toBeGreaterThan(0);
    expect(await count()).toBe(shown);
    await editSegment(db, made.id, group("Everyone"));
    expect(await count()).toBe((await db.list("leads")).length);
    await expect(createSegment(db, group("everyone"))).rejects.toThrow("already has this name");
    await deleteSegment(db, made.id);
    expect(await db.get("segments", made.id)).toBeNull();
  });

  it("leave their campaigns behind when deleted, but not while one is being built", async () => {
    const [segment] = (await db.list("segments")).filter((s) => s.name === "Campus clubs and events");
    const campaigns = await db.list("campaigns", { eq: { segment_id: segment.id } });
    const [run] = await db.insert("campaign_runs", [{ segment_id: segment.id, input: { goal: "x", budget: 0, days: 3, platforms: ["instagram"] } }]);
    await expect(deleteSegment(db, segment.id)).rejects.toThrow("being built");
    await db.update("campaign_runs", run.id, { status: "completed" });
    await deleteSegment(db, segment.id);
    for (const c of campaigns) expect(await db.get("campaigns", c.id)).toMatchObject({ name: c.name, segment_id: null });
  });
});
