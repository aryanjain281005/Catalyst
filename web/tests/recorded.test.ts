import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { askCopilot } from "@/lib/copilot";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import { AiUnavailable, generate } from "@/lib/llm";
import { CAMPAIGN_EXAMPLE, CONTENT_EXAMPLES, COPILOT_EXAMPLES, LEAD_EXAMPLES } from "@/lib/llm/examples";
import { writeInsight } from "@/lib/services/analytics";
import { nextStep, startRun, startRunSchema } from "@/lib/services/campaigns";
import { contentRequestSchema, createContent } from "@/lib/services/content";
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
    if (e.type === "answer") answer = e.text;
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

  it("is never used once a live database is set up", async () => {
    vi.stubEnv("APP_MODE", "");
    vi.stubEnv("SUPABASE_URL", "https://x.test");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "x");
    const s = await shop(TIMES[0]);
    await expect(generate(s.db, { kind: "weekly_insights", about: [], schema: z.any(), system: "", prompt: "" })).rejects.toThrow(/needs a key/);
  });
});
