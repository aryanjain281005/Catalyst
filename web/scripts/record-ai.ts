/**
 * Asks the real AI for every answer the keyless demo can show, and saves them.
 * Needs a key in .env.local. Run with `npm run record-ai`, or add words to redo only matching jobs.
 * With `-- --stale` it redoes only what our checks no longer accept, and tries each once.
 * With `-- --at=2027-01-02T15:30:00Z` it runs every job at that moment instead of today, and adds what it
 * records beside the versions already saved: playback uses the first version our checks accept then.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { askCopilot } from "@/lib/copilot";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Insight } from "@/lib/data/types";
import { CAMPAIGN_EXAMPLE, CHAT_EXAMPLE, CONTENT_EXAMPLES, COPILOT_EXAMPLES, INSTAGRAM_CHAT_EXAMPLE, LEAD_EXAMPLES, TEST_EXAMPLE } from "@/lib/llm/examples";
import { recordingKey, startTape, type Recording } from "@/lib/llm/recorded";
import { analyticsFacts, checkNarrative, getAnalytics, writeInsight } from "@/lib/services/analytics";
import { nextStep, startRun, startRunSchema } from "@/lib/services/campaigns";
import { chatSchema, readChat } from "@/lib/services/chat-intake";
import { contentRequestSchema, createContent } from "@/lib/services/content";
import { draftFollowups } from "@/lib/services/followups";
import { versionsSchema, writeVersions } from "@/lib/services/message-tests";
import { writeBriefs } from "@/lib/services/posters";
import { explainLead, listLeads } from "@/lib/services/leads";
import { suggestCaptions, TWEAKS } from "@/lib/services/posts";

const FILE = "lib/llm/recordings.json";
const GOAL = { new: "Say hello and find out what they need", contacted: "Get a reply", qualified: "Move them to a quote", proposal: "Get a decision on the quote", won: "Thank them and ask for a review", lost: "Win them back" };
const wait = (s: number) => new Promise((resolve) => setTimeout(resolve, s * 1000));
/** The sample data looks slightly different through the day, so answers about numbers are recorded at several hours. */
const AT = process.argv.find((w) => w.startsWith("--at="))?.slice(5);
if (AT && Number.isNaN(Date.parse(AT))) throw new Error(`Not a time: ${AT}`);
const at = (utc: string) => new Date(`${(AT ?? new Date().toISOString()).slice(0, 10)}T${utc}:00Z`);
const NOON = AT ? new Date(AT) : at("07:00");
const QUARTERS = Array.from({ length: 96 }, (_, i) => at(`${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`));
/** Ages and engagement change by the hour, so an answer quoting them would be wrong when played back. */
const AGES = /\b(\d+|one|two|three|four|few|several) (h|hours?|days?|weeks?) ago|yesterday|last \d+ days|in \d+ days|for \d+ days|(engagement|priority)[^.;]{0,40}\d/i;

async function shop(now: Date) {
  const store = demoBusinessStore(createDemoStore(now));
  const business = (await store.find())!;
  return { business, db: store.db(business.id), now };
}
type Shop = Awaited<ReturnType<typeof shop>>;

async function chat({ db, business, now }: Shop, message: string, lead_id: string | null = null) {
  let answer = "";
  for await (const e of askCopilot(db, business, { id: crypto.randomUUID(), thread_id: crypto.randomUUID(), message, lead_id }, now)) if (e.type === "failed") throw new Error(e.text); else if (e.type === "answer") answer = e.text;
  return answer;
}
async function campaign({ db, business, now }: Shop, input: unknown) {
  let run = (await startRun(db, startRunSchema.parse(input)))!;
  while (run.current_step !== "done") run = (await nextStep(db, business, run.id, now))!;
  const posts = await db.list("social_posts", { eq: { campaign_id: run.campaign_id! } });
  if (!posts.every((p) => p.poster_brief)) throw new Error("the posters have no brief");
}

/** Runs something as the keyless demo would, playing back what is saved. */
async function keyless<T>(work: () => Promise<T>): Promise<T> {
  const keys = [process.env.GEMINI_API_KEY, process.env.GROQ_API_KEY];
  process.env.GEMINI_API_KEY = process.env.GROQ_API_KEY = "";
  try {
    return await work();
  } finally {
    [process.env.GEMINI_API_KEY, process.env.GROQ_API_KEY] = keys;
  }
}

async function main() {
  const stale = process.argv.includes("--stale");
  const only = process.argv.slice(2).filter((w) => w !== "--stale" && !w.startsWith("--at="));
  const { db } = await shop(NOON);
  // Everyone who is near the top of the list at some hour of the day.
  const tops = new Map<string, Awaited<ReturnType<typeof listLeads>>[number]>();
  for (const now of [NOON, ...QUARTERS.filter((_, i) => i % 8 === 0)]) {
    const s = await shop(now);
    for (const l of (await listLeads(s.db, now)).filter((l) => l.status !== "won" && l.status !== "lost").slice(0, 10)) if (!tops.has(l.id)) tops.set(l.id, l);
  }
  // And the top 30 at noon, so most leads a visitor opens can be explained.
  for (const l of (await listLeads(db, NOON)).filter((l) => l.status !== "won" && l.status !== "lost").slice(0, 30)) if (!tops.has(l.id)) tops.set(l.id, l);
  const open = [...tops.values()];
  const busy = new Set((await db.list("sequences", { eq: { status: "active" } })).map((q) => q.lead_id));
  const posts = (await db.list("social_posts", { eq: { status: "scheduled" }, order: { by: "scheduled_at" } })).slice(0, 4);
  const jobs: [string, (s: Shop) => Promise<unknown>, Date?][] = [
    ...open.map((l): [string, (s: Shop) => Promise<unknown>] => [`explain ${l.name}`, (s) => explainLead(s.db, s.business, l.id, s.now)]),
    ...open.filter((l, i, all) => !busy.has(l.id) && (l.language || all.filter((x) => !busy.has(x.id)).indexOf(l) < 8)).map((l): [string, (s: Shop) => Promise<unknown>] => [`followups ${l.name}`, (s) =>
      draftFollowups(s.db, s.business, { lead_id: l.id, goal: GOAL[l.status], channels: ["whatsapp", "email"], count: 3 }, s.now)]),
    ...QUARTERS.map((now): [string, (s: Shop) => Promise<unknown>, Date] => [`insights ${now.toISOString().slice(11, 16)}`, (s) => writeInsight(s.db, s.business, s.now), now]),
    ["campaign form", async (s) => {
      const segment = (await s.db.list("segments", { eq: { name: CAMPAIGN_EXAMPLE.segment } }))[0];
      const { goal, budget, days, platforms } = CAMPAIGN_EXAMPLE;
      await campaign(s, { segment_id: segment.id, goal, budget, days, platforms });
    }],
    ["versions example", (s) => writeVersions(s.db, s.business, versionsSchema.parse(TEST_EXAMPLE))],
    ["chat example", async (s) => console.log("   ", JSON.stringify(await readChat(s.db, s.business, chatSchema.parse({ text: CHAT_EXAMPLE }))))],
    ["instagram chat example", async (s) => console.log("   ", JSON.stringify(await readChat(s.db, s.business, chatSchema.parse({ text: INSTAGRAM_CHAT_EXAMPLE, channel: "instagram" }))))],
    ...CONTENT_EXAMPLES.map((c): [string, (s: Shop) => Promise<unknown>] => [`content ${c.type} ${c.topic}`, async (s) => {
      const item = await createContent(s.db, s.business, contentRequestSchema.parse(c), s.now);
      if (c.type === "social") await writeBriefs(s.db, s.business, { content_item_id: item.id });
    }]),
    ...posts.map((p): [string, (s: Shop) => Promise<unknown>] => [`brief ${p.platform} ${p.caption.slice(0, 20)}`, (s) => writeBriefs(s.db, s.business, { post_ids: [p.id] })]),
    ...posts.flatMap((p) => (Object.keys(TWEAKS) as (keyof typeof TWEAKS)[]).map((tweak): [string, (s: Shop) => Promise<unknown>] =>
      [`captions ${p.platform} ${tweak} ${p.caption.slice(0, 20)}`, (s) => suggestCaptions(s.db, s.business, p.id, { caption: p.caption, tweak })])),
    ...COPILOT_EXAMPLES.map((q): [string, (s: Shop) => Promise<unknown>] => [`copilot ${q}`, async (s) => {
      console.log("   ", await chat(s, q));
      // The plan card's button must work too, so record the campaign it starts.
      const card = (await s.db.list("copilot_messages")).flatMap((m) => m.tool_calls).map((c) => c.card as { type?: string; proposal?: unknown } | undefined).find((c) => c?.type === "campaign");
      if (card) await campaign(s, card.proposal);
    }]),
    // On a later day playback may pick an earlier day's plan, so the campaign that plan starts is recorded too.
    ...(AT ? COPILOT_EXAMPLES : []).map((q): [string, (s: Shop) => Promise<unknown>] => [`copilot plan button ${q}`, async (s) => {
      await keyless(() => chat(s, q));
      const card = (await s.db.list("copilot_messages")).flatMap((m) => m.tool_calls).map((c) => c.card as { type?: string; proposal?: unknown } | undefined).find((c) => c?.type === "campaign");
      if (card) await campaign(s, card.proposal);
    }]),
    ...open.slice(0, 6).flatMap((l) => LEAD_EXAMPLES.map((q): [string, (s: Shop) => Promise<unknown>] => [`copilot ${q} ${l.name}`, async (s) => console.log("   ", await chat(s, q, l.id))])),
  ];

  /** True when a saved summary already fits the numbers at this hour. */
  const fits = async (now: Date, saved: Recording[]) => {
    const s = await shop(now);
    const facts = analyticsFacts(await getAnalytics(s.db, now));
    return saved.some((r) => r.key === recordingKey("weekly_insights", null) && checkNarrative(r.output as Insight["narrative"], facts) === null);
  };
  /** True when the demo can already play this without a key. */
  const plays = async (job: (s: Shop) => Promise<unknown>, now: Date) => {
    try {
      await keyless(async () => job(await shop(now)));
      return true;
    } catch {
      return false;
    }
  };
  const saved = JSON.parse(readFileSync(FILE, "utf8")) as Recording[];
  const failed: string[] = [];
  for (const [name, job, now = NOON] of jobs) {
    if (only.length && !only.some((w) => name.toLowerCase().includes(w.toLowerCase()))) continue;
    if (name.startsWith("insights") && (await fits(now, saved))) continue;
    if (stale && !name.startsWith("insights") && (await plays(job, now))) continue;
    for (let attempt = 1; ; attempt++) {
      const tape = startTape();
      try {
        await job(await shop(now));
        if (tape.some((r) => /\b(he|she|him|her|his)\b/i.test(JSON.stringify(r.output)))) throw new Error("guessed a gender");
        if (/^(explain|copilot)/.test(name) && tape.some((r) => AGES.test(JSON.stringify(r.output).replace(name.startsWith("copilot") ? /priority score of \d+/gi : "", "")))) throw new Error("quotes an age or a changing score");
        const keys = new Set(tape.map((r) => r.key));
        // Answers about numbers keep one version per hour, and per day with --at. Everything else is replaced.
        const rest = name.startsWith("insights") || AT ? saved : saved.filter((r) => !keys.has(r.key));
        saved.splice(0, saved.length, ...rest, ...tape);
        writeFileSync(FILE, `[\n${saved.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
        console.log(`saved ${name} (${tape.length})`);
        break;
      } catch (error) {
        console.log(`attempt ${attempt} failed: ${name}: ${(error as Error).message}`);
        if (stale || attempt === 8) { failed.push(name); break; }
        await wait(/quotes|guessed/.test((error as Error).message) ? 4 : 30);
      }
    }
    await wait(4); // Stay inside the free limits.
  }
  console.log(failed.length ? `Not recorded: ${failed.join("; ")}` : "All recorded");
}
void main();
