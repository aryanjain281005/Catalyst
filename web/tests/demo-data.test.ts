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

  it("gives plenty of leads a chat that matches their timeline, in three languages", () => {
    expect(data.conversations.length).toBeGreaterThanOrEqual(55);
    const leads = new Map(data.leads.map((l) => [l.id, l]));
    const said = Map.groupBy(data.messages, (m) => m.conversation_id);
    for (const talk of data.conversations) {
      const lead = leads.get(talk.lead_id)!;
      const rows = said.get(talk.id)!;
      const at = rows.map((m) => m.sent_at);
      expect(at).toEqual(at.toSorted());
      expect(at[0] >= lead.created_at && at.at(-1)! <= now.toISOString()).toBe(true);
      expect([talk.first_at, talk.last_at]).toEqual([at[0], at.at(-1)]);
      // Every amount in a quote is the lead's own order value.
      const quoted = data.lead_activities.some((a) => a.lead_id === lead.id && a.body === "Sent a quote" && a.channel === "whatsapp");
      if (quoted) expect(rows.some((m) => m.direction === "out" && m.body.includes(`₹${lead.est_value.toLocaleString("en-IN")}`)), lead.name).toBe(true);
      // Nothing waiting to go out may be older than the customer's last words.
      const waiting = data.followup_messages.filter((m) => m.lead_id === lead.id && ["draft", "scheduled", "due"].includes(m.status));
      for (const m of waiting) expect((talk.last_in_at ?? "") <= m.created_at, lead.name).toBe(true);
    }
    const words = data.messages.map((m) => m.body).join("\n");
    expect(words).toMatch(/How many days/);
    expect(words).toMatch(/kitne/i);
    expect(words).toMatch(/चाहिए/);
  });

  it("says the same in its chats on every day", () => {
    const later = generateDemoData({ businessId: "b", now: new Date("2027-02-03T09:00:00Z") });
    const words = (d: typeof data) => new Map(d.conversations.map((c) => [c.title, d.messages.filter((m) => m.conversation_id === c.id).map((m) => m.body)]));
    const [a, b] = [words(data), words(later)];
    for (const [name, rows] of a) expect(b.get(name)?.slice(0, 2), name).toEqual(rows.slice(0, 2));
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
