import { describe, expect, it } from "vitest";
import calendar from "@/lib/data/calendar/occasions-2026-2027.json";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Order } from "@/lib/data/types";
import { segmentContext } from "@/lib/services/after-sale";
import { inSegment, listSegments } from "@/lib/services/campaigns";
import { CALENDAR, calendarSchema, festivalRadar, lastYear, MIN_ORDERS, planFromRadar, radarCards, radarSegment, type CalendarDay } from "@/lib/services/radar";
import { editSegment, segmentSchema } from "@/lib/services/settings";

// Tuesday 15 December 2026, noon in India.
const now = new Date("2026-12-15T06:30:00Z");
const order = (id: string, lead_id: string, created_at: string, extra: Partial<Order> = {}): Order => ({
  id, business_id: "b", created_at, lead_id, quote_id: null, status: "delivered", total: 1000, paid: 1000, due_on: null, delivered_on: null, updated_at: created_at, ...extra,
});
// Noon in India on a day.
const on = (day: string) => `${day}T06:30:00.000Z`;
const days: CalendarDay[] = [
  { key: "fest", name: "Fest", date: "2026-01-14", source: "https://example.gov.in/2026", approximate: false },
  { key: "fest", name: "Fest", date: "2027-01-14", source: "https://example.gov.in/2027", approximate: false },
  { key: "late", name: "Late", date: "2027-01-27", source: "https://example.gov.in/2027", approximate: false },
  { key: "early", name: "Early", date: "2027-01-04", source: "https://example.gov.in/2027", approximate: true },
  { key: "edge", name: "Edge", date: "2027-01-05", source: "https://example.gov.in/2027", approximate: false },
  { key: "far", name: "Far", date: "2027-01-26", source: "https://example.gov.in/2027", approximate: false },
];

describe("the festival calendar", () => {
  it("passes its schema, with an https source on every row and each festival once a year", () => {
    expect(() => calendarSchema.parse(calendar)).not.toThrow();
    for (const row of CALENDAR) expect(row.source).toMatch(/^https:\/\/\S+$/);
    const seen = CALENDAR.map((r) => `${r.key} ${r.date.slice(0, 4)}`);
    expect(new Set(seen).size).toBe(seen.length);
    // Every festival has last year's date for this year's, so the radar can compare them.
    for (const r of CALENDAR.filter((r) => r.date.startsWith("2027"))) expect(seen).toContain(`${r.key} 2026`);
  });

  it("has the dates the government lists give for the big ones", () => {
    const at = (key: string, year: string) => CALENDAR.find((r) => r.key === key && r.date.startsWith(year))?.date;
    expect(at("diwali", "2026")).toBe("2026-11-08");
    expect(at("diwali", "2027")).toBe("2027-10-29");
    expect(at("holi", "2027")).toBe("2027-03-23");
    expect(at("raksha-bandhan", "2027")).toBe("2027-08-17");
  });
});

describe("the radar, with a fixed clock", () => {
  const anyone = () => true;

  it("counts last year's orders ten days either side, by the day in India, leaving out cancelled ones", () => {
    const orders = [
      order("a", "1", on("2026-01-04")), order("b", "2", on("2026-01-24")), order("c", "2", on("2026-01-14"), { total: 500 }),
      order("d", "3", on("2026-01-03")), order("e", "3", "2026-01-24T20:00:00.000Z"), // 25 Jan in India
      order("f", "4", on("2026-01-10"), { status: "cancelled" }),
    ];
    expect(lastYear(orders, "2026-01-14", (id) => id !== "2")).toEqual({ from: "2026-01-04", to: "2026-01-24", orders: 3, rupees: 2500, customers: 2, reachable: 1 });
  });

  it("covers festivals from 21 to 42 days ahead, and shows only those with 3 or more orders last year", () => {
    const three = ["a", "b", "c"].map((id, i) => order(id, id, on(`2026-01-1${i}`)));
    const { firstYear, cards } = radarCards({ now, orders: three, reachable: anyone, since: "2025-06-01", days });
    expect(firstYear).toBe(false);
    expect(cards.map((c) => c.key)).toEqual(["fest"]);
    expect(cards[0]).toMatchObject({ days: 30, last: { date: "2026-01-14", orders: 3, rupees: 3000, customers: 3, source: "https://example.gov.in/2026" } });
    expect(radarCards({ now, orders: three.slice(0, MIN_ORDERS - 1), reachable: anyone, since: "2025-06-01", days }).cards).toEqual([]);
  });

  it("gives a young shop every festival in range, marked with no history", () => {
    const { firstYear, cards } = radarCards({ now, orders: [], reachable: anyone, since: "2026-11-01", days });
    expect(firstYear).toBe(true);
    // 4 Jan is 20 days ahead and 27 Jan is 43.
    expect(cards.map((c) => [c.key, c.days])).toEqual([["edge", 21], ["fest", 30], ["far", 42]]);
    expect(cards.find((c) => c.key === "edge")!.last).toBeNull();
    expect(radarSegment(cards.find((c) => c.key === "edge")!)).toBeNull();
  });

  it("makes at least two cards from the demo's own history, with rupees that add up from its orders", async () => {
    const store = demoBusinessStore(createDemoStore(now));
    const db = store.db((await store.find())!.id);
    const { firstYear, cards } = await festivalRadar(db, now);
    expect(firstYear).toBe(false);
    expect(cards.filter((c) => c.last && c.last.orders >= MIN_ORDERS).length).toBeGreaterThanOrEqual(2);
    const orders = await db.list("orders");
    for (const c of cards) expect(c.last!.rupees).toBe(lastYear(orders, c.last!.date, () => true).rupees);
  });
});

describe("planning a campaign from a radar card", () => {
  it("makes one group of last year's buyers who agreed to offers, and reuses it", async () => {
    const store = demoBusinessStore(createDemoStore(now));
    const db = store.db((await store.find())!.id);
    const [card] = (await festivalRadar(db, now)).cards;
    const plan = (await planFromRadar(db, card.key, now))!;
    expect(plan.goal).toContain(card.name);
    expect((await planFromRadar(db, card.key, now))!.segment_id).toBe(plan.segment_id);
    const segment = (await listSegments(db, now)).find((s) => s.id === plan.segment_id)!;
    expect(segment.count).toBe(card.last!.reachable);
    expect(segment.filter).toEqual({ bought: { from: card.last!.from, to: card.last!.to }, reachable: true });
    expect(await planFromRadar(db, "not-a-festival", now)).toBeNull();

    // Editing the group's name in Settings keeps its order window and consent rule.
    await editSegment(db, plan.segment_id, segmentSchema.parse({ name: "Sankranti buyers", filter: {} }));
    expect((await db.get("segments", plan.segment_id))!.filter).toEqual(segment.filter);
  });

  it("leaves out buyers who opted out or never agreed, and leads who bought outside the window", async () => {
    const store = demoBusinessStore(createDemoStore(now));
    const db = store.db((await store.find())!.id);
    const ctx = await segmentContext(db, now);
    const [card] = (await festivalRadar(db, now)).cards;
    const filter = radarSegment(card)!.filter;
    const leads = await db.list("leads");
    const buyers = leads.filter((l) => inSegment(l, { bought: filter.bought }, ctx));
    expect(buyers).toHaveLength(card.last!.customers);
    const kept = leads.filter((l) => inSegment(l, filter, ctx));
    expect(kept.every((l) => l.marketing_ok && !ctx.optedOut.has(l.id))).toBe(true);
    expect(kept.length).toBeLessThan(buyers.length);
    ctx.optedOut.add(kept[0].id);
    expect(leads.filter((l) => inSegment(l, filter, ctx))).toHaveLength(kept.length - 1);
  });
});
