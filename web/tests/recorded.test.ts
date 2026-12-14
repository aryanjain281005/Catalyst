import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { askCopilot } from "@/lib/copilot";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import { AiUnavailable, generate } from "@/lib/llm";
import { CAMPAIGN_EXAMPLE, CONTENT_EXAMPLES, COPILOT_EXAMPLES, LEAD_EXAMPLES, SAMPLE_EXPORTS } from "@/lib/llm/examples";
import { writeInsight } from "@/lib/services/analytics";
import { nextStep, startRun, startRunSchema } from "@/lib/services/campaigns";
import { importChats, importOptions } from "@/lib/services/conversations";
import { contentRequestSchema, createContent } from "@/lib/services/content";
import { readLead } from "@/lib/services/extraction";
import { draftFollowups } from "@/lib/services/followups";
import { explainLead, listLeads } from "@/lib/services/leads";

/** The sample data changes a little through the day, so playback has to work at any hour and on later dates. */
const TIMES = ["2026-12-15T01:00:00Z", "2026-12-18T06:30:00Z", "2026-12-24T12:00:00Z", "2027-01-02T15:30:00Z", "2027-01-09T20:00:00Z"].map((t) => new Date(t));

async function shop(now: Date) {
  const store = demoBusinessStore(createDemoStore(now));
  const business = (await store.find())!;
  return { business, db: store.db(business.id), now };
}

beforeEach(() => {
  vi.stubEnv("APP_MODE", "demo");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("GROQ_API_KEY", "");
  vi.stubGlobal("fetch", () => { throw new Error("Recorded mode must never call out"); });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function chat({ db, business, now }: Awaited<ReturnType<typeof shop>>, message: string, lead_id: string | null = null) {
  let answer = "";
  const steps: string[] = [];
  for await (const e of askCopilot(db, business, { id: crypto.randomUUID(), thread_id: crypto.randomUUID(), message, lead_id }, now)) {
    if (e.type !== "step") answer = e.text;
    else if (e.step.ok !== null) steps.push(`${e.step.name} ${e.step.ok}`);
  }
  return { answer, steps };
}
const broken = /recorded examples|reliably|went wrong|more steps|busy/;

describe.each(TIMES)("recorded answers at %s", (now) => {
  it("cover the dashboard, the top leads and every content example", async () => {
    const s = await shop(now);
    expect((await writeInsight(s.db, s.business, now)).narrative.points).toHaveLength(3);
    const open = (await listLeads(s.db, now)).filter((l) => l.status === "proposal").slice(0, 3);
    for (const lead of open) expect(await explainLead(s.db, s.business, lead.id, now)).toMatchObject({ reason: expect.any(String) });
    for (const example of CONTENT_EXAMPLES) expect(await createContent(s.db, s.business, contentRequestSchema.parse(example), now)).toMatchObject({ created_by: "ai" });
    expect((await s.db.list("ai_generations")).every((g) => g.provider === "recorded")).toBe(true);
  });

  it("read the three sample chats, with evidence for everything found", async () => {
    const s = await shop(now);
    const files = Object.values(SAMPLE_EXPORTS).map((name) => ({ name, bytes: readFileSync(`public/samples/${name}`) }));
    const { results } = await importChats(s.db, s.business, files, importOptions.parse({ action: "import" }), now);
    for (const r of results) {
      if (!r.ok) throw new Error(r.message);
      await s.db.update("conversations", (await s.db.list("conversations", { eq: { lead_id: r.lead.id } }))[0].id, { unread_since: now.toISOString() });
      expect((await readLead(s.db, s.business, r.lead.id, now))?.found, r.file).toBeGreaterThan(0);
    }
  });

  it("build the example campaign from start to finish", async () => {
    const s = await shop(now);
    const [segment] = await s.db.list("segments", { eq: { name: CAMPAIGN_EXAMPLE.segment } });
    let run = (await startRun(s.db, startRunSchema.parse({ ...CAMPAIGN_EXAMPLE, segment_id: segment.id })))!;
    while (run.current_step !== "done") run = (await nextStep(s.db, s.business, run.id, now))!;
    expect(run.campaign_id).toBeTruthy();
  });

  it("answer every suggested Copilot question, and the plan's button works", async () => {
    for (const question of COPILOT_EXAMPLES) {
      const s = await shop(now);
      const { answer, steps } = await chat(s, question);
      expect(answer).not.toMatch(broken);
      expect(steps.length).toBeGreaterThan(0);
      expect(steps.filter((x) => x.endsWith("false"))).toEqual([]);
      const card = (await s.db.list("copilot_messages")).flatMap((m) => m.tool_calls).map((c) => c.card as { type?: string; proposal?: unknown } | undefined).find((c) => c?.type === "campaign");
      if (!card) continue;
      let run = (await startRun(s.db, startRunSchema.parse(card.proposal)))!;
      while (run.current_step !== "done") run = (await nextStep(s.db, s.business, run.id, now))!;
      expect(run.campaign_id).toBeTruthy();
    }
    const s = await shop(now);
    const [lead] = await listLeads(s.db, now);
    for (const question of LEAD_EXAMPLES) expect((await chat(s, question, lead.id)).answer).not.toMatch(broken);
  });
});

describe("without a recording", () => {
  it("says so plainly instead of making something up", async () => {
    const s = await shop(TIMES[0]);
    await expect(createContent(s.db, s.business, contentRequestSchema.parse({ type: "ad", topic: "Something new" }), s.now)).rejects.toThrow(/plays back recorded examples/);
    expect((await chat(s, "What is the weather?")).answer).toMatch(/plays back recorded examples/);
    const lead = (await s.db.list("leads")).find((l) => l.phone)!;
    await expect(draftFollowups(s.db, s.business, { lead_id: lead.id, goal: "Something new", channels: ["whatsapp"], count: 1 }, s.now)).rejects.toThrow(AiUnavailable);
  });

  it("is never used for a real business", async () => {
    const s = await shop(TIMES[0]);
    await expect(generate(s.db, { kind: "weekly_insights", about: [], schema: z.any(), system: "", prompt: "" })).rejects.toThrow(/needs a key/);
    const own = { ...s.business, is_demo: false };
    await expect(createContent(s.db, own, contentRequestSchema.parse(CONTENT_EXAMPLES[0]), s.now)).rejects.toThrow(/needs a key/);
    expect((await chat({ ...s, business: own }, COPILOT_EXAMPLES[0])).answer).toMatch(/needs a key/);
  });
});

describe("when every provider fails", () => {
  beforeEach(() => { vi.stubEnv("GEMINI_API_KEY", "x"); vi.stubEnv("GROQ_API_KEY", "x"); });

  it("plays the recording for the sample business, and labels everything made from it", async () => {
    const s = await shop(TIMES[0]);
    const [lead] = (await listLeads(s.db, s.now)).filter((l) => l.status === "proposal");
    await explainLead(s.db, s.business, lead.id, s.now);
    expect((await s.db.list("lead_scores", { eq: { lead_id: lead.id } }))[0]).toMatchObject({ recorded: true, reason: expect.any(String) });
    expect(await createContent(s.db, s.business, contentRequestSchema.parse(CONTENT_EXAMPLES[0]), s.now)).toMatchObject({ recorded: true });
    expect(await writeInsight(s.db, s.business, s.now)).toMatchObject({ recorded: true });
    expect((await chat(s, COPILOT_EXAMPLES[0])).answer).not.toMatch(broken);
    expect((await s.db.list("copilot_messages", { eq: { role: "assistant" } })).every((m) => m.recorded)).toBe(true);
    expect((await s.db.list("content_items")).filter((c) => c.created_by === "demo").every((c) => !c.recorded)).toBe(true);
  });

  it("still says the AI is busy when there is no recording, or the business is real", async () => {
    const s = await shop(TIMES[0]);
    await expect(createContent(s.db, s.business, contentRequestSchema.parse({ type: "ad", topic: "Something new" }), s.now)).rejects.toThrow(/couldn't write this just now/);
    const own = { ...s.business, is_demo: false };
    await expect(createContent(s.db, own, contentRequestSchema.parse(CONTENT_EXAMPLES[0]), s.now)).rejects.toThrow(/couldn't write this just now/);
    expect((await chat({ ...s, business: own }, COPILOT_EXAMPLES[0])).answer).toMatch(/busy/);
  });

  it("asks again live next time instead of keeping the recording", async () => {
    const s = await shop(TIMES[0]);
    const [lead] = (await listLeads(s.db, s.now)).filter((l) => l.status === "proposal");
    await explainLead(s.db, s.business, lead.id, s.now);
    const fetched = vi.fn(() => { throw new Error("down"); });
    vi.stubGlobal("fetch", fetched);
    await explainLead(s.db, s.business, lead.id, s.now);
    expect(fetched).toHaveBeenCalled();
  });
});
