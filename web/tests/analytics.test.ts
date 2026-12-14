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
  const facts = [
    { id: "F1", fact: "63 new leads, 40 the week before" }, { id: "F2", name: "Referral", fact: "Referral: 10 leads, 4 orders (40%). All other sources together: 12% ordered." },
    { id: "F3", name: "Fest", fact: 'Campaign "Fest": ₹6,000 spent, ₹20,000 revenue.' }, { id: "F4", name: "Sneha A.", fact: "Sneha A. is worth ₹2,976. The average open lead is worth ₹1,200." },
  ];
  const point = (fact: string, insight: string, action = "Follow up with them") => ({ fact, insight, action, go_to: "leads" as const });
  const points = [point("F2", "Referral leads order 40% of the time, against 12% elsewhere"), point("F3", "Fest spent ₹6,000 and brought ₹20,000"), point("F4", "Sneha A. is worth ₹2,976, where ₹1,200 is average")];
  const good = { headline: "63 new leads this week", points };
  const swap = (p: ReturnType<typeof point>) => checkNarrative({ ...good, points: [p, ...points.slice(1)] }, facts);

  it("rejects numbers that aren't in the cited facts, in every field", () => {
    expect(checkNarrative(good, facts)).toBeNull();
    expect(checkNarrative({ ...good, headline: "Up 54%" }, facts)).toMatch(/headline uses the number 54%/);
    expect(swap({ ...points[0], action: "Call all 80" })).toMatch(/80/);
    expect(swap(points[1])).toMatch(/same fact/);
  });

  it("rejects general advice: each point needs a named source, campaign or lead, and two numbers to compare", () => {
    expect(swap(point("F1", "63 new leads, up from 40"))).toMatch(/no source, campaign or lead/);
    expect(swap(point("F2", "One source orders 40% of the time, against 12%"))).toMatch(/must name "Referral"/);
    expect(swap(point("F2", "Referral leads are valuable"))).toMatch(/two numbers/);
    expect(checkNarrative({ ...good, points: points.slice(1) }, facts)).toMatch(/exactly 3/);
  });

  it("are refused while there is nothing to compare", async () => {
    for (const table of ["leads", "campaign_metrics", "social_posts"] as const) for (const row of await db.list(table)) await db.remove(table, row.id);
    await expect(writeInsight(db, business, now, [])).rejects.toThrow(/enough to compare/);
  });

  it("are saved once a week, with the facts they rest on", async () => {
    // The facts themselves name their subject and hold two numbers.
    const own = analyticsFacts(await getAnalytics(db, now)).filter((f) => f.name).slice(0, 3);
    const reply = (headline: string) => JSON.stringify({ headline, points: own.map((f) => point(f.id, f.fact.slice(0, 220))) });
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
