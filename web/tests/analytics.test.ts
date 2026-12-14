import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import { analyticsFacts, checkNarrative, currentInsight, getAnalytics, writeInsight } from "@/lib/services/analytics";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("analytics", () => {
  it("adds up to the stored rows", async () => {
    const a = await getAnalytics(db, now);
    const leads = await db.list("leads");
    const won = leads.filter((l) => l.status === "won");
    expect(a.total).toBe(leads.length);
    expect(a.revenue).toBe(won.reduce((t, l) => t + l.est_value, 0));
    expect(a.openCount + a.closed).toBe(a.total);
    expect(a.sources.reduce((t, s) => t + s.leads, 0)).toBe(a.total);
    expect(a.sources.reduce((t, s) => t + s.revenue, 0)).toBe(a.revenue);
    expect(a.bands.reduce((t, b) => t + b.value, 0)).toBe(a.openValue);
    expect(a.priorities.reduce((t, p) => t + p.count, 0)).toBe(a.openCount);
    expect(a.daily).toHaveLength(30);
    expect(a.daily.at(-1)!.day).toBe("2026-12-14");
  });

  it("counts a lost lead up to the furthest stage it reached", async () => {
    const before = await getAnalytics(db, now);
    const [lead] = await db.insert("leads", [{ name: "A", status: "lost", created_at: now.toISOString() }]);
    await db.insert("lead_activities", [{ lead_id: lead.id, type: "status_changed", detail: { from: "qualified", to: "proposal" } }, { lead_id: lead.id, type: "status_changed", detail: { from: "proposal", to: "lost" } }]);
    const after = await getAnalytics(db, now);
    expect(after.funnel.map((s, i) => s.count - before.funnel[i].count)).toEqual([1, 1, 1, 1, 0]);
    after.funnel.slice(1).forEach((s, i) => expect(s.count).toBeLessThanOrEqual(after.funnel[i].count));
  });

  it("compares the last 7 days with the 7 before, and nothing older", async () => {
    const before = (await getAnalytics(db, now)).week.leads;
    const at = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
    await db.insert("leads", [1, 6.9, 7.1, 13.9, 14.1].map((d) => ({ name: "A", created_at: at(d) })));
    expect((await getAnalytics(db, now)).week.leads).toEqual({ now: before.now + 2, before: before.before + 2 });
  });

  it("works for a business with no data", async () => {
    for (const lead of await db.list("leads")) await db.remove("leads", lead.id);
    const a = await getAnalytics(db, now);
    expect(a).toMatchObject({ total: 0, revenue: 0, sources: [] });
    expect(analyticsFacts(a).every((f) => !/NaN|null|undefined|Infinity/.test(f.fact))).toBe(true);
  });
});

describe("weekly insights", () => {
  const facts = [{ id: "F1", fact: "63 new leads" }, { id: "F2", fact: "7 orders worth ₹21,083" }, { id: "F3", fact: "4 are hot" }];
  const point = (fact: string, insight: string, action = "Follow up with them") => ({ fact, insight, action, go_to: "leads" as const });
  const good = { headline: "63 new leads, 7 orders", points: [point("F1", "63 arrived"), point("F2", "7 orders, ₹21,083"), point("F3", "4 hot leads wait")] };

  it("rejects numbers that aren't in the cited facts, in every field", () => {
    expect(checkNarrative(good, facts)).toBeNull();
    expect(checkNarrative({ ...good, headline: "Up 54%" }, facts)).toMatch(/headline uses the number 54/);
    expect(checkNarrative({ ...good, points: [point("F1", "63 arrived", "Call all 80"), ...good.points.slice(1)] }, facts)).toMatch(/80/);
    expect(checkNarrative({ ...good, points: [good.points[0], good.points[0], good.points[1]] }, facts)).toMatch(/same fact/);
  });

  it("are saved once a week, with the facts they rest on", async () => {
    const reply = (headline: string) => JSON.stringify({ headline, points: [point("F1", "Leads came in"), point("F2", "Orders came in"), point("F3", "Replies came in")] });
    const complete = vi.fn(async () => reply("First")).mockResolvedValueOnce(reply("First")).mockResolvedValueOnce(reply("Second"));
    const provider = { name: "fake", model: () => "fake", available: () => true, complete };
    await writeInsight(db, business, now, [provider]);
    await writeInsight(db, business, now, [provider]);
    const rows = await db.list("insights");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ week_start: "2026-12-14", narrative: { headline: "Second" } });
    expect(rows[0].metrics.facts.length).toBeGreaterThan(10);
    expect(await currentInsight(db, new Date("2026-12-21T06:30:00Z"))).toBeNull();
  });
});
