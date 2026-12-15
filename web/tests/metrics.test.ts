import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Lead, Order, Quote, QuoteItem } from "@/lib/data/types";
import {
  conversionBySource, costPerOrder, lostReasons, MIN_N, quoteWinRate, repeatRate, responseTimeEffect, revenueByOccasion, unfollowedQuotes,
} from "@/lib/metrics";
import { findLeaks, leakReport, METRICS, shopRows } from "@/lib/services/leaks";
import { CALENDAR } from "@/lib/services/radar";

const NOW = new Date("2026-12-15T06:30:00Z");
const DAY = 86_400_000;
const ago = (days: number, hours = 0) => new Date(NOW.getTime() - days * DAY - hours * 3_600_000).toISOString();

let rows: Awaited<ReturnType<typeof shopRows>>;
let sql: PGlite;
const one = async <T = Record<string, unknown>>(q: string) => (await sql.query<T>(q)).rows;

/** The sample business, copied into plain tables, so every number can be worked out again in SQL by hand. */
beforeAll(async () => {
  const store = demoBusinessStore(createDemoStore(NOW));
  const db = store.db((await store.find())!.id);
  rows = await shopRows(db, NOW);
  sql = new PGlite();
  await sql.exec(`
    create table leads (id text, created_at timestamptz, status text, source text, est_value numeric, lost_reason text, campaign_id text);
    create table quotes (id text, lead_id text, status text, total numeric, sent_at timestamptz);
    create table quote_items (quote_id text, position int, description text);
    create table orders (id text, lead_id text, status text, total numeric, paid numeric, created_at timestamptz);
    create table activities (lead_id text, type text, occurred_at timestamptz);
    create table messages (conversation_id text, direction text, sent_at timestamptz);
    create table conversations (id text, lead_id text);
    create table campaigns (id text, name text);
    create table campaign_metrics (campaign_id text, spend numeric);
  `);
  const put = async (table: string, cols: string[], list: Record<string, unknown>[]) => {
    for (const r of list) await sql.query(`insert into ${table} (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")})`, cols.map((c) => r[c] ?? null));
  };
  await put("leads", ["id", "created_at", "status", "source", "est_value", "lost_reason", "campaign_id"], rows.leads);
  await put("quotes", ["id", "lead_id", "status", "total", "sent_at"], rows.quotes);
  await put("quote_items", ["quote_id", "position", "description"], rows.items);
  await put("orders", ["id", "lead_id", "status", "total", "paid", "created_at"], rows.orders);
  await put("activities", ["lead_id", "type", "occurred_at"], await db.list("lead_activities"));
  await put("messages", ["conversation_id", "direction", "sent_at"], await db.list("messages"));
  await put("conversations", ["id", "lead_id"], await db.list("conversations"));
  await put("campaigns", ["id", "name"], rows.campaigns);
  await put("campaign_metrics", ["campaign_id", "spend"], rows.metrics);
  await sql.exec(`create view sent as
    select lead_id, occurred_at as at from activities where type = 'message_sent' and occurred_at <= '${NOW.toISOString()}'
    union all select c.lead_id, m.sent_at from messages m join conversations c on c.id = m.conversation_id where m.direction = 'out' and m.sent_at <= '${NOW.toISOString()}'`);
}, 60_000);

describe("metrics on the sample business match SQL worked out by hand", () => {
  it("conversion by source", async () => {
    const m = conversionBySource(rows.leads);
    const bySql = await one<{ source: string; n: number; won: number }>(`select source, count(*)::int n, count(*) filter (where status = 'won')::int won from leads where status in ('won', 'lost') group by source`);
    expect(m.n).toBe(bySql.reduce((t, r) => t + r.n, 0));
    for (const r of bySql) expect(m.breakdown.find((b) => b.key === r.source)).toMatchObject({ n: r.n, hits: r.won, rate: r.n >= MIN_N ? r.won / r.n : null });
  });

  it("reply speed, with the first message the shop sent", async () => {
    const m = responseTimeEffect(rows.leads, rows.firstOut, NOW);
    const bySql = await one<{ bucket: string; n: number; won: number }>(`
      select case when f.at is null then 'never' when f.at - l.created_at <= interval '1 hour' then 'under 1 hour'
                  when f.at - l.created_at <= interval '6 hours' then '1 to 6 hours' when f.at - l.created_at <= interval '24 hours' then '6 to 24 hours' else 'later' end bucket,
             count(*)::int n, count(*) filter (where l.status = 'won')::int won
      from leads l left join (select lead_id, min(at) at from sent group by lead_id) f on f.lead_id = l.id
      where l.created_at <= timestamptz '${NOW.toISOString()}' - interval '14 days' group by 1`);
    expect(m.breakdown.map((b) => [b.key, b.n, b.hits]).sort()).toEqual(bySql.map((r) => [r.bucket, r.n, r.won]).sort());
    // The sample shows the effect the leak report is about.
    const fast = m.breakdown.find((b) => b.key === "under 1 hour")!;
    const later = m.breakdown.filter((b) => b.key !== "under 1 hour");
    expect(fast.rate!).toBeGreaterThan(later.reduce((t, b) => t + b.hits, 0) / later.reduce((t, b) => t + b.n, 0) + 0.1);
  });

  it("quote win rate, by price band and by product", async () => {
    const m = quoteWinRate(rows.quotes, rows.items);
    const [all] = await one<{ n: number; won: number }>(`select count(*)::int n, count(*) filter (where status = 'accepted')::int won from quotes where status in ('accepted', 'declined', 'expired')`);
    expect([m.n, m.value]).toEqual([all.n, all.n >= MIN_N ? all.won / all.n : null]);
    const bands = await one<{ band: string; n: number; won: number; rupees: number }>(`
      select case when total < 1000 then 'under ₹1,000' when total < 5000 then '₹1,000 to ₹5,000' else 'over ₹5,000' end band,
             count(*)::int n, count(*) filter (where status = 'accepted')::int won, sum(total)::int rupees
      from quotes where status in ('accepted', 'declined', 'expired') group by 1`);
    for (const b of bands) expect(m.breakdown.find((x) => x.key === b.band)).toMatchObject({ n: b.n, hits: b.won, rupees: b.rupees });
    const products = await one<{ product: string; n: number }>(`
      select coalesce((select description from quote_items i where i.quote_id = q.id order by position limit 1), 'no lines') product, count(*)::int n
      from quotes q where status in ('accepted', 'declined', 'expired') group by 1`);
    expect(m.byProduct.map((r) => [r.key, r.n]).sort()).toEqual(products.map((r) => [r.product, r.n]).sort());
  });

  it("quotes nobody followed up", async () => {
    const m = unfollowedQuotes(rows.quotes, rows.lastOut, NOW);
    const [r] = await one<{ n: number; left: number; rupees: number }>(`
      select count(*)::int n, count(*) filter (where not exists (select 1 from sent s where s.lead_id = q.lead_id and s.at > q.sent_at))::int left,
             coalesce(sum(total) filter (where not exists (select 1 from sent s where s.lead_id = q.lead_id and s.at > q.sent_at)), 0)::int rupees
      from quotes q where status in ('sent', 'viewed') and sent_at <= timestamptz '${NOW.toISOString()}' - interval '2 days'`);
    expect([m.n, m.quotes.length, m.value]).toEqual([r.n, r.left, r.rupees]);
  });

  it("lost reasons, repeat rate, festival revenue and cost per order", async () => {
    const reasons = await one<{ reason: string; n: number; rupees: number }>(`select coalesce(lost_reason, 'not recorded') reason, count(*)::int n, sum(est_value)::int rupees from leads where status = 'lost' group by 1`);
    expect(lostReasons(rows.leads).breakdown.map((b) => [b.key, b.hits, b.rupees]).sort()).toEqual(reasons.map((r) => [r.reason, r.n, r.rupees]).sort());

    const [repeat] = await one<{ n: number; again: number }>(`
      select count(*)::int n, count(*) filter (where orders >= 2)::int again from (
        select lead_id, count(*) orders, min(created_at) first from orders where status <> 'cancelled' group by lead_id
      ) c where exists (select 1 from orders o where o.lead_id = c.lead_id and o.status <> 'cancelled' and o.created_at <= timestamptz '${NOW.toISOString()}' - interval '30 days')`);
    expect(repeatRate(rows.orders, NOW)).toMatchObject({ n: repeat.n, breakdown: [{ hits: repeat.again }] });

    const festivals = revenueByOccasion(rows.orders, CALENDAR, NOW);
    for (const b of festivals.breakdown) {
      const day = CALENDAR.find((d) => `${d.name} ${d.date.slice(0, 4)}` === b.key)!.date;
      const [r] = await one<{ n: number; rupees: number }>(`select count(*)::int n, coalesce(sum(total), 0)::int rupees from orders
        where status <> 'cancelled' and (created_at at time zone 'Asia/Kolkata')::date between date '${day}' - 10 and date '${day}' + 10`);
      expect([b.n, b.rupees]).toEqual([r.n, r.rupees]);
    }
    expect(festivals.breakdown.length).toBeGreaterThan(0);

    const cost = await one<{ name: string; spend: number; orders: number }>(`
      select c.name, (select sum(spend) from campaign_metrics m where m.campaign_id = c.id)::int spend,
             (select count(*) from leads l where l.campaign_id = c.id and l.status = 'won')::int orders
      from campaigns c where (select sum(spend) from campaign_metrics m where m.campaign_id = c.id) > 0`);
    const m = costPerOrder(rows.campaigns, rows.metrics, rows.leads);
    expect(m.breakdown.map((b) => [b.key, b.rupees, b.n]).sort()).toEqual(cost.map((c) => [c.name, c.spend, c.orders]).sort());
    const spend = cost.reduce((t, c) => t + c.spend, 0), orders = cost.reduce((t, c) => t + c.orders, 0);
    expect(m.value).toBe(orders ? Math.round(spend / orders) : null);
  });
});

describe("the leak report", () => {
  it("lists at most five leaks, largest first, each adding up to its rows", async () => {
    const leaks = findLeaks(rows);
    expect(leaks.length).toBeGreaterThan(2);
    expect(leaks.length).toBeLessThanOrEqual(5);
    for (const [i, l] of leaks.entries()) {
      expect(l.rupees).toBe(l.rows.reduce((t, r) => t + r.rupees, 0));
      expect(l.definition.length).toBeGreaterThan(20);
      expect(l.fix.href).toMatch(/^\//);
      if (i) expect(l.rupees).toBeLessThanOrEqual(leaks[i - 1].rupees);
    }
    expect(leaks.map((l) => l.key)).toContain("slow_replies");
  });

  it("leaves out the reply-speed leak when the difference is small or rests on too few leads", () => {
    const lead = (i: number, status: Lead["status"]) => ({ id: `l${i}`, created_at: ago(20), status, est_value: 1000, source: "website" }) as Lead;
    const make = (fastWon: number, slowWon: number, each = 12) => {
      const leads = [...Array(each)].map((_, i) => lead(i, i < fastWon ? "won" : "lost")).concat([...Array(each)].map((_, i) => lead(100 + i, i < slowWon ? "won" : "lost")));
      const firstOut = new Map(leads.map((l, i) => [l.id, new Date(Date.parse(l.created_at) + (i < each ? 0.5 : 5) * 3_600_000).toISOString()]));
      return findLeaks({ ...rows, leads: leads as typeof rows.leads, firstOut, quotes: [], orders: [], campaigns: [], sequences: [] }).map((l) => l.key);
    };
    expect(make(6, 2)).toContain("slow_replies");
    expect(make(6, 5)).not.toContain("slow_replies");
    expect(make(4, 0, 6)).not.toContain("slow_replies");
  });

  it("gives every metric the Copilot can ask for", async () => {
    for (const run of Object.values(METRICS)) expect(run(rows)).toMatchObject({ n: expect.any(Number), definition: expect.any(String), breakdown: expect.any(Array) });
    const store = demoBusinessStore(createDemoStore(NOW));
    const report = await leakReport(store.db((await store.find())!.id), NOW);
    expect(report.leaks).toEqual(findLeaks(rows));
  });
});

describe("rates from fewer than ten cases", () => {
  it("are left out, with the count kept", () => {
    const leads = [...Array(9)].map((_, i) => ({ id: `l${i}`, status: i < 3 ? "won" : "lost", source: "referral", est_value: 0 }) as Lead);
    expect(conversionBySource(leads)).toMatchObject({ value: null, n: 9, breakdown: [{ key: "referral", n: 9, hits: 3, rate: null }] });
    const ten = [...leads, { id: "l9", status: "won", source: "referral", est_value: 0 } as Lead];
    expect(conversionBySource(ten).value).toBe(0.4);
  });

  it("put replies in the right bucket at the edges, and wait 14 days before counting a lead", () => {
    const at = (id: string, hours: number) => [{ id, created_at: ago(15), status: "won" } as Lead, [id, new Date(Date.parse(ago(15)) + hours * 3_600_000).toISOString()] as const] as const;
    const cases = [at("a", 1), at("b", 1.01), at("c", 6), at("d", 24), at("e", 25)];
    const young = { id: "f", created_at: ago(13), status: "won" } as Lead;
    const m = responseTimeEffect([...cases.map(([l]) => l), young], new Map(cases.map(([, p]) => p)), NOW);
    expect(m.n).toBe(5);
    expect(m.breakdown.map((b) => [b.key, b.n])).toEqual([["under 1 hour", 1], ["1 to 6 hours", 2], ["6 to 24 hours", 1], ["later", 1]]);
  });

  it("count a repeat customer only once their first order is 30 days old, and skip cancelled orders", () => {
    const order = (lead: string, days: number, status: Order["status"] = "delivered") => ({ id: `${lead}${days}`, lead_id: lead, created_at: ago(days), status, total: 100, paid: 100 }) as Order;
    const m = repeatRate([order("a", 40), order("a", 5), order("b", 40), order("b", 3, "cancelled"), order("c", 10), order("c", 2)], NOW);
    expect(m).toMatchObject({ n: 2, value: null, breakdown: [{ hits: 1 }] });
  });

  it("treat a quote as followed up only after something was sent later", () => {
    const quote = (id: string, days: number, status: Quote["status"] = "sent") => ({ id, lead_id: id, status, total: 1000, sent_at: ago(days) }) as Quote;
    const m = unfollowedQuotes([quote("a", 3), quote("b", 3), quote("c", 1), quote("d", 5, "accepted")], new Map([["a", ago(2)], ["b", ago(3)]]), NOW);
    expect([m.n, m.quotes.map((q) => q.id), m.value]).toEqual([2, ["b"], 1000]);
  });

  it("name a quote's product from its first line", () => {
    const q = (id: string, status: Quote["status"], total: number) => ({ id, status, total }) as Quote;
    const item = (quote_id: string, position: number, description: string) => ({ quote_id, position, description }) as QuoteItem;
    const m = quoteWinRate([q("a", "accepted", 500), q("b", "declined", 6000), q("c", "sent", 100)], [item("a", 1, "Frame"), item("a", 0, "A3 poster"), item("b", 0, "Bulk")]);
    expect(m.byProduct.map((r) => [r.key, r.n, r.hits])).toEqual([["A3 poster", 1, 1], ["Bulk", 1, 0]]);
    expect(m.breakdown.map((r) => [r.key, r.n])).toEqual([["under ₹1,000", 1], ["over ₹5,000", 1]]);
  });
});
