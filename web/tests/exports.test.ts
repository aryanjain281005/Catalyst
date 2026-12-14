import { beforeEach, describe, expect, it } from "vitest";
import { parseCsv, readLeads, toCsv } from "@/lib/csv";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { listCampaigns } from "@/lib/services/campaigns";
import { csvFile, exportCampaigns, exportFollowups, exportLeads } from "@/lib/services/exports";
import { filtersSchema, leadPage } from "@/lib/services/lead-list";
import { importLeads } from "@/lib/services/leads";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  db = store.db((await store.find())!.id);
});
const table = (csv: string) => {
  const [head, ...rows] = parseCsv(csv);
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
};

describe("CSV text", () => {
  it("comes back the same, whatever is in it", () => {
    const rows = [["a,b", 'say "hi"', "two\nlines", "₹1,299 नमस्ते", "", "+91 98765 43210", "-5"]];
    expect(parseCsv(toCsv(["1", "2", "3", "4", "5", "6", "7"], rows))[1]).toEqual(rows[0]);
  });
  it.each(["=HYPERLINK(\"http://x\")", "+cmd|' /C calc'!A0", "@SUM(A1)", "-2+3+cmd", "\t=1"])("never lets %s run as a formula", (bad) =>
    expect(parseCsv(toCsv(["x"], [[bad]]))[1][0]).toBe(`'${bad}`));
  it("starts with a mark Excel understands, and names the file by day", async () => {
    const file = csvFile("leads", "a", now);
    expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([0xef, 0xbb, 0xbf, 97]);
    expect(file.headers.get("content-disposition")).toContain("leads-2026-12-14.csv");
  });
});

describe("leads", () => {
  it.each([{}, { status: "all" }, { source: "instagram", status: "won" }, { q: "poster", band: "hot" }, { view: "board", source: "whatsapp" }])("hold exactly what the filters %j show, across pages", async (asked) => {
    const filters = filtersSchema.parse(asked);
    const rows = table(await exportLeads(db, filters, now));
    expect(rows).toHaveLength((await leadPage(db, filters, now)).found);
    expect(rows.length).toBeGreaterThan(0);
  });
  it("can be imported again", async () => {
    const csv = await exportLeads(db, filtersSchema.parse({ status: "all" }), now);
    const read = readLeads(csv);
    if ("error" in read) throw new Error(read.error);
    const before = await db.list("leads");
    for (const l of before) await db.remove("leads", l.id);
    const result = await importLeads(db, read.rows);
    expect(result).toMatchObject({ added: before.length, duplicates: 0, problems: [] });
    const after = new Map((await db.list("leads")).map((l) => [l.name, l]));
    for (const l of before) expect(after.get(l.name)).toMatchObject({ email: l.email, phone: l.phone, source: l.source, interest: l.interest, est_value: l.est_value, campaign_id: l.campaign_id, buyer_type: l.buyer_type, language: l.language, visits: l.visits, do_not_email: l.do_not_email });
  });
});

describe("follow-ups and campaigns", () => {
  it("has one row for each message", async () => {
    const rows = table(await exportFollowups(db));
    const messages = await db.list("followup_messages");
    expect(rows).toHaveLength(messages.length);
    expect(rows.filter((r) => r.Status === "Replied")).toHaveLength(messages.filter((m) => m.status === "replied").length);
    expect(rows.every((r) => r.Lead && r.Text)).toBe(true);
  });
  it("shows the same figures as the campaign pages", async () => {
    const rows = table(await exportCampaigns(db));
    const { campaigns } = await listCampaigns(db);
    expect(rows.map((r) => [r.Campaign, r.Spent, r.Leads, r.Orders, r.Revenue])).toEqual(campaigns.map((c) => [c.name, ...[c.results.spend, c.results.leads, c.results.orders, c.results.revenue].map(String)]));
  });
});
