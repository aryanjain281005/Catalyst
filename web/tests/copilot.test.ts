import { beforeEach, describe, expect, it, vi } from "vitest";
import { askCopilot, checkAnswer, getThread, listThreads, replay, type CopilotEvent } from "@/lib/copilot";
import { ref } from "@/lib/copilot/tools";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import type { ChatProvider, ChatReply, ChatRequest, Provider } from "@/lib/llm/providers";
import { listLeads } from "@/lib/services/leads";
import { quietLeads } from "@/lib/services/followups";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
let calls = 0;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

const call = (name: string, args: Record<string, unknown> = {}): ChatReply => ({ text: "", calls: [{ id: `c${calls++}`, name, args }] });
const say = (text: string): ChatReply => ({ text, calls: [] });
const model = (...replies: (ChatReply | Error)[]) => {
  const seen: ChatRequest[] = [];
  const chat = vi.fn(async (request: ChatRequest) => {
    seen.push(structuredClone({ ...request, signal: undefined }) as unknown as ChatRequest);
    const next = replies.shift() ?? say("Done.");
    if (next instanceof Error) throw next;
    return next;
  });
  return { name: "fake", model: () => "fake", available: () => true, chat, seen } satisfies ChatProvider & { seen: ChatRequest[] };
};
const writer: Provider = {
  name: "writer", model: () => "writer", available: () => true,
  complete: async () => JSON.stringify({ messages: [1, 4].map((d) => ({ channel: "whatsapp", days_from_now: d, time_of_day: "evening", subject: "", body: "Hello, shall we print it?" })) }),
};
const thread_id = "11111111-1111-4111-8111-111111111111";
async function ask(message: string, chat: ChatProvider | ChatProvider[], lead_id: string | null = null) {
  const events: CopilotEvent[] = [];
  for await (const e of askCopilot(db, business, { id: crypto.randomUUID(), thread_id, message, lead_id }, now, [chat].flat(), [writer])) events.push(e);
  return events;
}
const quiet = async () => quietLeads(await listLeads(db, now), await db.list("sequences"), now).filter((l) => l.phone);

describe("answer check", () => {
  const sources = ['{"facts":["63 new leads, ₹21,083, in the last 7 days"],"shown":[{"id":"a"},{"id":"b"},{"id":"c"}]}'];
  it.each([
    ["There were 64 new leads", /64/], ["You got 7 orders", /7 \(order\)/], ["Call these 4 leads", /4/], ["Call these four leads", /4/], ["It made ₹63", /₹63/], ["I've scheduled the messages", /only prepare/], ["We sent it", /only prepare/],
    ["She wants a quote", /they\/them/], ["So. ".repeat(130), /too long/], ["About ninety five leads", /digits/],
  ])("sends back: %s", (text, problem) => expect(checkAnswer(text, sources)).toMatch(problem));
  it.each(["63 new leads worth ₹21,083", "3 of them are hot", "Call these three leads", "Start with the first one", "Press Approve and schedule to queue them", "Hello! What shall we do?"])("accepts: %s", (text) => expect(checkAnswer(text, sources)).toBeNull());
});

describe("copilot", () => {
  it("looks things up, shows a card, and never tells the model surnames or contact details", async () => {
    const m = model(call("search_leads", { limit: 3 }), say("Start with the first one."));
    const events = await ask("Who first?", m);
    expect(events.map((e) => (e.type === "step" ? `${e.type} ${e.step.ok}` : e.type))).toEqual(["step null", "step true", "answer"]);
    const told = JSON.stringify(m.seen[1].messages);
    for (const lead of await db.list("leads")) {
      if (lead.email) expect(told).not.toContain(lead.email);
      if (lead.phone) expect(told).not.toContain(lead.phone);
      expect(told).not.toContain(lead.name);
    }
    const [turn] = await getThread(db, business, thread_id);
    expect(turn).toMatchObject({ question: "Who first?", answer: "Start with the first one.", steps: [{ ok: true, card: { type: "leads" } }] });
    expect(await listThreads(db)).toEqual([{ id: thread_id, title: "Who first?" }]);
  });

  it("suggests open leads only, but can still find a customer by name", async () => {
    const won = (await db.list("leads", { eq: { status: "won" } }))[0];
    const events = await ask("Who?", model(call("search_leads", { limit: 10 }), call("search_leads", { text: won.name.split(" ")[0] }), say("Here.")));
    const [open, named] = events.flatMap((e) => (e.type === "step" && e.step.card?.type === "leads" ? [e.step.card] : []));
    expect(open.leads.every((l) => l.status !== "won" && l.status !== "lost")).toBe(true);
    expect(named.total).toBeGreaterThan(0);
  });

  it("writes drafts only, and can't schedule them itself", async () => {
    const [a, b] = await quiet();
    const events = await ask("Write to both and schedule it", model(call("draft_followups", { lead_ids: [ref(a.id), ref(b.id)], goal: "Get a reply" }), call("schedule_followups"), say("Two drafts are ready to approve.")));
    expect(events.at(-1)).toEqual({ type: "answer", text: "Two drafts are ready to approve.", recorded: false });
    for (const lead of [a, b]) {
      // The sample data gives some leads a finished follow-up from before.
      const open = (await db.list("sequences", { eq: { lead_id: lead.id } })).filter((s) => s.status !== "completed");
      expect(open).toMatchObject([{ status: "draft" }]);
      expect((await db.list("followup_messages", { eq: { sequence_id: open[0].id } })).map((x) => x.status)).toEqual(["draft", "draft"]);
    }
  });

  it("leaves an existing draft alone unless asked to replace it", async () => {
    const [lead] = await quiet();
    const [draft] = await db.insert("sequences", [{ lead_id: lead.id, goal: "Mine", status: "draft" }]);
    const m = model(call("draft_followups", { lead_ids: [ref(lead.id)], goal: "Other" }), say("There is a draft already."));
    await ask("Write to them", m);
    expect((await db.list("sequences", { eq: { lead_id: lead.id } })).filter((s) => s.status !== "completed")).toMatchObject([{ id: draft.id, goal: "Mine" }]);
    expect(JSON.stringify(m.seen[1].messages)).toContain("nothing was written");
  });

  it("only prepares a campaign, and ignores a budget the owner never gave", async () => {
    const proposed = async (message: string) => {
      const events = await ask(message, model(call("create_campaign", { goal: "Sell frames to cafes", budget: 8000, days: 45, new_group: { name: "Frames", product: "Framed poster" } }), say("Check the plan.")));
      return events.flatMap((e) => (e.type === "step" && e.step.card?.type === "campaign" ? [e.step.card] : []))[0];
    };
    expect(await proposed("Plan something for cafes")).toMatchObject({ proposal: { budget: 5000, days: 14 }, run_id: null });
    expect(await proposed("Plan it with ₹8,000")).toMatchObject({ proposal: { budget: 8000 } });
    expect(await db.list("campaign_runs")).toHaveLength(0);
  });

  it("turns tool mistakes into something the model can recover from", async () => {
    const m = model(call("delete_everything"), call("get_lead", { lead_id: "ffffffff" }), call("search_leads", { limit: 500 }), say("I couldn't find that lead."));
    const events = await ask("Open lead X", m);
    expect(events.filter((e) => e.type === "step" && e.step.ok === false)).toHaveLength(3);
    expect(events.at(-1)).toMatchObject({ type: "answer", text: "I couldn't find that lead." });
  });

  it("has a wrong answer corrected once, then falls back to the cards", async () => {
    const fixed = await ask("Leads?", model(call("get_analytics", { topic: "week" }), say("You got 9999 leads."), say("It was a busy week.")));
    expect(fixed.at(-1)).toMatchObject({ text: "It was a busy week." });
    const stuck = await ask("Leads?", model(say("You got 9999 leads."), say("Really, 9999.")));
    expect(stuck.at(-1)).toMatchObject({ type: "failed", kept: false, text: expect.stringMatching(/another way/) });
    const looked = await ask("Leads?", model(call("get_analytics", { topic: "week" }), say("You got 9999 leads."), say("Really, 9999.")));
    expect(looked.at(-1)).toMatchObject({ type: "failed", kept: true, text: expect.stringMatching(/results shown above/) });
  });

  it("finds leaks and reads a metric, and may state only the numbers in them", async () => {
    const m = model(call("find_leaks"), call("get_metric", { name: "response_time" }), say("You may be losing ₹99,999 to slow replies."), say("Slow first replies cost the most. Answer new enquiries first."));
    const events = await ask("Where am I losing money?", m);
    const steps = events.flatMap((e) => (e.type === "step" && e.step.ok !== null ? [e.step] : []));
    expect(steps.map((s) => s.card)).toMatchObject([{ type: "numbers", title: "Where money is being lost", href: "/insights/leaks" }, { type: "numbers", title: "Orders by first-reply time" }]);
    const told = JSON.stringify(m.seen[2].messages);
    expect(told).toContain("under 1 hour: ");
    expect(told).toContain("That is what happened here, not proof");
    // The invented figure was sent back, and the second try was shown.
    expect(JSON.stringify(m.seen[3].messages)).toMatch(/99,999 is not in any tool result/);
    expect(events.at(-1)).toMatchObject({ type: "answer", text: "Slow first replies cost the most. Answer new enquiries first." });
  });

  it("gives no rate the model could quote when there are fewer than ten cases", async () => {
    for (const lead of (await db.list("leads")).filter((l) => l.status === "won" || l.status === "lost").slice(9)) await db.update("leads", lead.id, { status: "qualified", converted_at: null, lost_reason: null });
    const m = model(call("get_metric", { name: "conversion_by_source" }), say("There is not enough data yet."));
    await ask("Which channel brings orders?", m);
    const told = JSON.stringify(m.seen[1].messages);
    expect(told).toContain("not enough data");
    expect(told).not.toMatch(/\d+%/);
  });

  it("carries on with the next provider in the middle of a chat", async () => {
    const first = model(call("get_analytics", { topic: "week" }), new Error("down"));
    const second = model(say("A good week."));
    expect((await ask("How was it?", [first, second])).at(-1)).toMatchObject({ text: "A good week." });
    expect(second.seen[0].messages.map((x) => x.role)).toEqual(["user", "assistant", "tool"]);
  });

  it("stops after a few rounds, and never saves an error as an answer", async () => {
    const loop = model(...Array.from({ length: 20 }, () => call("get_analytics", { topic: "week" })));
    expect((await ask("Loop", loop)).at(-1)).toMatchObject({ type: "failed", kept: true, text: expect.stringMatching(/more steps/) });
    expect(loop.chat).toHaveBeenCalledTimes(6);
    expect((await ask("Hello?", model(new Error("down")))).at(-1)).toMatchObject({ type: "failed", kept: false, text: expect.stringMatching(/busy/) });
    // The lookups stay. The question that led to nothing is gone, so the next one isn't answered together with it.
    expect((await getThread(db, business, thread_id)).map((t) => [t.question, t.steps.length, t.answer])).toEqual([["Loop", 6, ""]]);
    const next = model(say("Hi."));
    await ask("Hi", next);
    expect(next.seen[0].messages.filter((x) => x.role === "user").map((x) => x.text)).toEqual(["Loop", "Hi"]);
  });

  it("remembers recent turns with their tool results, and drops calls that never finished", async () => {
    await ask("One", model(call("get_analytics", { topic: "week" }), say("First.")));
    await ask("Two", model(say("Second.")));
    const m = model(say("Third."));
    await ask("Three", m);
    expect(m.seen[0].messages.map((x) => x.role)).toEqual(["user", "assistant", "tool", "assistant", "user", "assistant", "user"]);
    const rows = await db.list("copilot_messages", { order: { by: "created_at" } });
    expect(replay(rows.filter((r) => r.role !== "tool")).some((x) => x.role === "assistant" && x.calls.length > 0)).toBe(false);
  });
});
