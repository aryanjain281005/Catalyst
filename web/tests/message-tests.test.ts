import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, Lead, MessageTest, Version } from "@/lib/data/types";
import type { Provider } from "@/lib/llm/providers";
import { fill } from "@/lib/outreach";
import { chanceBetter } from "@/lib/scoring/chance";
import { approveSequence, changeMessage, draftFollowups } from "@/lib/services/followups";
import { countReplies, createTest, deleteTest, endTest, listTests, nextVersion, testSchema, writeVersions } from "@/lib/services/message-tests";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
let leads: Lead[];
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const busy = new Set((await db.list("sequences", { in: { status: ["draft", "active"] } })).map((s) => s.lead_id));
  const gone = new Set((await db.list("lead_activities", { eq: { type: "opted_out" } })).map((a) => a.lead_id));
  leads = (await db.list("leads", { in: { status: ["contacted", "qualified", "proposal"] } })).filter((l) => l.phone && !l.language && !busy.has(l.id) && !gone.has(l.id) && !l.do_not_email);
});

const input = { goal: "Get a reply" as const, step: 1, channel: "whatsapp" as const, a: { body: "Hi {name}, still keen on the {product}?" }, b: { body: "Hi {name}, can we help with the {product}?" } };
const start = (change: object = {}) => createTest(db, testSchema.parse({ ...input, ...change }));
const message = (body: string, day = 0) => ({ channel: "whatsapp", days_from_now: day, time_of_day: "morning", subject: "", body });
function writer(count = 1) {
  const asked: string[] = [];
  const provider: Provider = { name: "fake", model: () => "fake", available: () => true, complete: async (q) => { asked.push(JSON.stringify(q)); return JSON.stringify({ messages: Array.from({ length: count }, (_, i) => message(`Written by AI, number ${i + 1}`, i * 2)), open_questions: [] }); } };
  return { asked, provider };
}
async function draft(lead: Lead, count = 1, w = writer(count)) {
  const s = (await draftFollowups(db, business, { lead_id: lead.id, goal: "Get a reply", channels: ["whatsapp"], count }, now, [w.provider]))!;
  return { s, asked: w.asked, messages: (await db.list("followup_messages", { eq: { sequence_id: s.id } })).sort((a, b) => a.step - b.step) };
}
const rows = (a: [number, number], b: [number, number]) => ([["a", a], ["b", b]] as [Version, [number, number]][]).flatMap(([version, [sent, replied]]) =>
  Array.from({ length: sent }, (_, i) => ({ version, status: i < replied ? "replied" as const : "sent" as const })));

describe("splitting leads", () => {
  it("is even, whatever the coin says", () => {
    for (const coin of [0, 0.3, 0.99]) {
      const given: { version: Version; status: "draft" }[] = [];
      for (let i = 0; i < 21; i++) given.push({ version: nextVersion(given, () => coin), status: "draft" });
      expect(Math.abs(given.filter((g) => g.version === "a").length - given.filter((g) => g.version === "b").length)).toBe(1);
    }
  });
  it("puts each lead on one side, with their own name and product filled in", async () => {
    const test = await start();
    const sides: string[] = [];
    for (const lead of leads.slice(0, 6)) {
      const { messages: [m], asked } = await draft(lead);
      expect(m).toMatchObject({ test_id: test.id, created_by: "user", recorded: false });
      expect(m.body).toBe(fill(m.version === "a" ? test.body_a : test.body_b, lead));
      expect(m.body).not.toMatch(/[{}]/);
      expect(asked[0]).toContain("already written");
      sides.push(m.version!);
    }
    expect(sides.filter((s) => s === "a")).toHaveLength(3);
  });
  it("keeps a lead on the same side when their draft is written again", async () => {
    await start();
    for (const lead of leads.slice(0, 4)) {
      const before = (await draft(lead)).messages[0].version;
      for (let i = 0; i < 3; i++) expect((await draft(lead)).messages[0].version).toBe(before);
    }
  });
  it("only changes the message being tested", async () => {
    await start({ step: 2 });
    const { messages } = await draft(leads[0], 3);
    expect(messages.map((m) => m.version !== null)).toEqual([false, true, false]);
    expect(messages[0].body).toBe("Written by AI, number 1");
    expect((await draft(leads[1], 1)).messages[0].version).toBeNull(); // There is no second message.
  });
  it("leaves out leads who are written to in another language", async () => {
    await start();
    const lead = await db.update("leads", leads[0].id, { language: "hindi" });
    const provider: Provider = { ...writer().provider, complete: async () => JSON.stringify({ messages: [message("नमस्ते, क्या आपको पोस्टर चाहिए?")], open_questions: [] }) };
    expect((await draft(lead, 1, { asked: [], provider })).messages[0]).toMatchObject({ version: null, body: "नमस्ते, क्या आपको पोस्टर चाहिए?" });
  });
});

describe("counting replies", () => {
  it("waits for 20 sends, then suggests the one with the better rate", () => {
    expect(countReplies(rows([10, 2], [9, 6]))).toMatchObject({ total: 19, better: null, chance: null });
    expect(countReplies(rows([10, 2], [10, 6]))).toMatchObject({ total: 20, better: "b", a: { rate: 20 }, b: { rate: 60 } });
    expect(countReplies(rows([10, 5], [12, 6])).better).toBeNull();
    expect(countReplies(rows([20, 5], [0, 0])).better).toBeNull();
    expect(countReplies([])).toMatchObject({ a: { rate: null }, b: { rate: null } });
  });
  it("leaves out drafts, cancelled messages and words the owner changed", async () => {
    const test = await start();
    const [one, two, three] = [await draft(leads[0]), await draft(leads[1]), await draft(leads[2])];
    for (const { s } of [one, two]) await approveSequence(db, s.id, now);
    const [first, second] = [one.messages[0], two.messages[0]];
    await changeMessage(db, business, first.id, { action: "send", via: "copied" }, now);
    await changeMessage(db, business, first.id, { action: "reply", body: "Yes please", opted_out: false }, now);
    await changeMessage(db, business, second.id, { action: "edit", subject: null, body: "My own words", scheduled_at: new Date(now.getTime() + 864e5).toISOString() }, now);
    expect(await db.get("followup_messages", second.id)).toMatchObject({ test_id: null, version: null });
    await changeMessage(db, business, second.id, { action: "send", via: "copied" }, now);
    expect(three.messages[0].status).toBe("draft");
    const counted = (await listTests(db)).find((t) => t.id === test.id)!;
    expect(counted.total).toBe(1);
    expect(counted[first.version!]).toEqual({ sent: 1, replied: 1, rate: 100 });
  });
});

describe("the chance that it isn't luck", () => {
  const side = (sent: number, replied: number) => ({ sent, replied });
  it("is even when nothing is known or both did the same, and adds up to 1", () => {
    expect(chanceBetter(side(0, 0), side(0, 0))).toBeCloseTo(0.5, 10);
    expect(chanceBetter(side(10, 4), side(10, 4))).toBeCloseTo(0.5, 10);
    expect(chanceBetter(side(12, 7), side(10, 3)) + chanceBetter(side(10, 3), side(12, 7))).toBeCloseTo(1, 10);
  });
  it("matches a value worked out by hand, and grows with more sends", () => {
    expect(chanceBetter(side(1, 1), side(1, 0))).toBeCloseTo(5 / 6, 10); // Beta(2, 1) against Beta(1, 2)
    expect(chanceBetter(side(100, 60), side(100, 40))).toBeGreaterThan(chanceBetter(side(10, 6), side(10, 4)));
    expect(chanceBetter(side(500, 300), side(500, 200))).toBeLessThanOrEqual(1);
  });
});

describe("starting and ending a test", () => {
  it.each([
    [{ b: input.a }, /the same/], [{ a: { body: "Hi {first_name}" } }, /Only \{name\}/], [{ channel: "email" }, /needs a subject/], [{ a: { body: "x".repeat(351) } }, /under 350/], [{ step: 5 }, /1 to 4/],
  ])("refuses %j", (change, why) => expect(testSchema.safeParse({ ...input, ...change }).error!.issues[0].message).toMatch(why));
  it("allows one running test for a message", async () => {
    await start();
    await expect(start()).rejects.toThrow(/already running/);
    await expect(start({ step: 2 })).resolves.toMatchObject({ step: 2 });
  });
  it("uses the winner in every later draft, until it is stopped", async () => {
    const test = await start();
    await endTest(db, test.id, { action: "end", winner: "b" });
    for (const lead of leads.slice(0, 3)) expect((await draft(lead)).messages[0]).toMatchObject({ body: fill(test.body_b, lead), version: null, test_id: null });
    await endTest(db, test.id, { action: "end", winner: null });
    expect((await draft(leads[3])).messages[0].body).toBe("Written by AI, number 1");
  });
  it("keeps the messages when a test is deleted", async () => {
    const test = await start();
    const { messages: [m] } = await draft(leads[0]);
    await deleteTest(db, test.id);
    expect(await db.get("followup_messages", m.id)).toMatchObject({ test_id: null, body: m.body });
  });
});

describe("versions written by AI", () => {
  const good = { a: { idea: "Ask", subject: "", body: "Hi {name}, is your {product} still on your mind?" }, b: { idea: "Help", subject: "", body: "Hi {name}, want a hand choosing your {product}?" } };
  const ask = (...replies: object[]) => writeVersions(db, business, { goal: "Get a reply", step: 1, channel: "whatsapp" }, [{ name: "fake", model: () => "fake", available: () => true, complete: async () => JSON.stringify(replies.shift() ?? {}) }]);
  it("pass the same checks as every message", async () => {
    expect(await ask(good)).toMatchObject({ ...good, recorded: false });
    expect(await ask({ ...good, b: { ...good.b, body: "Hi {name}, 20% off your {product}?" } }, good)).toMatchObject(good);
    expect(await ask({ ...good, b: { ...good.b, body: "Want a hand?" } }, good)).toMatchObject(good);
  });
});

describe("the sample test", () => {
  it("counts replies that are on the leads' own timelines", async () => {
    const [test] = await listTests(db);
    expect(test.created_by).toBe("demo");
    expect(test.total).toBeGreaterThanOrEqual(20);
    expect(Math.abs(test.a.sent - test.b.sent)).toBeLessThanOrEqual(1);
    for (const m of await db.list("followup_messages", { eq: { test_id: (test as MessageTest).id } })) {
      const log = await db.list("lead_activities", { eq: { lead_id: m.lead_id } });
      expect(log.some((a) => a.type === "message_sent" && a.channel === "whatsapp" && a.occurred_at === m.scheduled_at)).toBe(true);
      expect(log.some((a) => a.type === "reply_received" && a.occurred_at > m.scheduled_at!)).toBe(m.status === "replied");
    }
  });
});
