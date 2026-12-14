import { describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import { generateDemoData } from "@/lib/data/generator";
import { INSERT_ORDER } from "@/lib/data/types";

const now = new Date("2026-12-14T09:00:00Z");
const make = () => generateDemoData({ businessId: "b", now });
const data = make();

describe("demo data", () => {
  it("is the same every time, unless unique ids are requested", () => {
    expect(make()).toEqual(data);
    const fresh = generateDemoData({ businessId: "b", now, uniqueIds: true });
    expect(fresh.leads[0].id).not.toBe(data.leads[0].id);
    expect(new Set(fresh.leads.map((l) => l.id)).size).toBe(fresh.leads.length);
  });

  it("has enough leads from every source and in every stage", () => {
    expect(data.leads.length).toBeGreaterThanOrEqual(150);
    for (const source of ["instagram", "website", "whatsapp", "referral"])
      expect(data.leads.filter((l) => l.source === source).length).toBeGreaterThan(5);
    for (const status of ["new", "contacted", "qualified", "proposal", "won", "lost"])
      expect(data.leads.filter((l) => l.status === status).length).toBeGreaterThan(3);
  });

  it("never logs activity in the future or before the lead existed", () => {
    const created = new Map(data.leads.map((l) => [l.id, l.created_at]));
    for (const a of data.lead_activities) {
      expect(a.occurred_at <= now.toISOString()).toBe(true);
      expect(a.occurred_at >= created.get(a.lead_id)!).toBe(true);
    }
  });

  it("labels everything as demo data and uses no real contact details", () => {
    expect(data.leads.every((l) => l.is_demo)).toBe(true);
    expect(data.leads.every((l) => !l.email || l.email.endsWith("@example.com"))).toBe(true);
    expect([...data.campaigns, ...data.social_posts, ...data.followup_messages].every((r) => r.created_by === "demo")).toBe(true);
  });

  it("lists parent tables before the tables that reference them", () => {
    const seen = new Set<string>();
    for (const table of INSERT_ORDER)
      for (const row of data[table]) {
        for (const [key, value] of Object.entries(row))
          if (key.endsWith("_id") && key !== "business_id" && value) expect(seen.has(value as string)).toBe(true);
        seen.add(row.id);
      }
  });
});

describe("demo provider", () => {
  const db = demoBusinessStore(createDemoStore(now)).db("b");

  it("filters, sorts and limits", async () => {
    const rows = await db.list("leads", { in: { status: ["won", "lost"] }, order: { by: "est_value", ascending: false }, limit: 5 });
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => ["won", "lost"].includes(r.status))).toBe(true);
    expect(rows.map((r) => r.est_value)).toEqual(rows.map((r) => r.est_value).toSorted((a, b) => b - a));
  });

  it("creates, updates and deletes without leaking internal objects", async () => {
    const [lead] = await db.insert("leads", [{ name: "Test" }]);
    expect(lead.status).toBe("new");
    lead.name = "Changed outside";
    expect((await db.get("leads", lead.id))!.name).toBe("Test");
    expect((await db.update("leads", lead.id, { status: "won" })).status).toBe("won");
    await db.remove("leads", lead.id);
    expect(await db.get("leads", lead.id)).toBeNull();
  });
});
