import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkAnswer } from "@/lib/copilot";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, Lead } from "@/lib/data/types";
import type { Provider } from "@/lib/llm/providers";
import { answerBook, answerSchema, answerTo, activeAnswers, changeAnswer, logQuestions, MAX_ANSWERS, saveAnswer } from "@/lib/services/business-facts";
import { contentRequestSchema, createContent } from "@/lib/services/content";
import { draftFollowups, followupBoard, leadFollowups } from "@/lib/services/followups";
import { typeOf } from "@/lib/services/trust";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
let leads: Lead[];
beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const store = demoBusinessStore(createDemoStore(now));
  business = { ...(await store.find())!, is_demo: false };
  db = store.db(business.id);
  for (const f of await db.list("business_facts")) await db.remove("business_facts", f.id);
  for (const q of await db.list("open_question_log")) await db.remove("open_question_log", q.id);
  leads = (await followupBoard(db, business, now)).quiet.filter((l) => l.phone).slice(0, 2);
});
const ai = (...replies: object[]) => {
  const complete = vi.fn<Provider["complete"]>(async () => JSON.stringify(replies.length > 1 ? replies.shift() : replies[0]));
  return { name: "fake", model: () => "fake-1", available: () => true, complete } satisfies Provider;
};
const message = (body: string) => ({ channel: "whatsapp", days_from_now: 0, time_of_day: "morning", subject: "", body });
const draft = (lead: Lead, provider: Provider) => draftFollowups(db, business, { lead_id: lead.id, goal: "Get a reply", channels: ["whatsapp"], count: 1 }, now, [provider]);
const save = (question: string, answer: string) => saveAnswer(db, business, answerSchema.parse({ question, answer }), {}, now);

it("an answer given once is used for everyone after", async () => {
  const [first, second] = leads;
  const hello = message(`Hi ${first.name.split(" ")[0]}, shall we print it?`);
  const asked = await draft(first, ai({ messages: [hello], open_questions: [`${first.name.split(" ")[0]} asked how fast you deliver`] }));
  expect((await leadFollowups(db, business, first))[0].open_questions).toHaveLength(1);
  expect((await answerBook(db)).unanswered).toMatchObject([{ people: 1 }]);

  await save("How long does delivery take?", "3–4 days within Chennai, 6–7 days elsewhere");
  // The first lead's draft stops asking, though the saved row is unchanged.
  expect((await leadFollowups(db, business, first))[0].open_questions).toEqual([]);
  expect((await db.get("sequences", asked!.id))?.open_questions).toHaveLength(1);
  expect((await answerBook(db)).unanswered).toEqual([]);

  // The next lead's draft is sent back when it asks again, and passes with the saved answer.
  const provider = ai({ messages: [message("Hi! Shall we print it?")], open_questions: ["They asked about delivery time."] }, { messages: [message("Hi! Delivery takes 3 to 4 days within Chennai. Shall we print it?")], open_questions: [] });
  const next = await draft(second, provider);
  expect(next?.open_questions).toEqual([]);
  expect(provider.complete).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(provider.complete.mock.calls[0])).toContain("3–4 days within Chennai, 6–7 days elsewhere");
  const [log] = await db.list("ai_generations", { order: { by: "created_at", ascending: false }, limit: 1 });
  expect(typeOf(log.rejections[0].reason)).toBe("Promises not in your saved answers");
});

it("takes the question off the list itself when the AI keeps asking", async () => {
  await save("How long does delivery take?", "3–4 days");
  const sequence = await draft(leads[0], ai({ messages: [message("Hi! Shall we print it?")], open_questions: ["They asked about delivery time.", "Do you print on cloth?"] }));
  expect(sequence?.open_questions).toEqual(["Do you print on cloth?"]);
});

it("content may repeat a saved time, and nothing else", async () => {
  await save("How long does delivery take?", "3–4 days within the city");
  const request = contentRequestSchema.parse({ type: "ad", topic: "Poster delivery for hostels", platforms: [] });
  const provider = ai({ title: "Posters", body: "We deliver in the city in 2 days." }, { title: "Posters", body: "We deliver in the city in 3 to 4 days." });
  expect(await createContent(db, business, request, now, [provider])).toMatchObject({ body: "We deliver in the city in 3 to 4 days." });
});

describe("saving", () => {
  it("keeps one answer per question, however it is worded", async () => {
    const a = await save("How long does delivery take?", "3–4 days");
    const b = await save("How many days for delivery?", "5 days");
    expect(b.id).toBe(a.id);
    expect((await activeAnswers(db)).map((f) => [f.question, f.answer, f.topic])).toEqual([["How long does delivery take?", "5 days", "delivery"]]);
    expect(answerTo(business, await activeAnswers(db), "Asha asked how fast you deliver", ["Asha"])?.answer).toBe("5 days");
    expect(answerTo(business, await activeAnswers(db), "Do you deliver outside Tamil Nadu?")).toBeNull();
  });
  it("refuses contact details, because answers go to the AI", async () => {
    await expect(save("How can I pay?", "UPI to shop@okbank")).rejects.toThrow(/Leave phone numbers/);
    await expect(save("Where can I call?", "On 98765 43210")).rejects.toThrow(/Leave phone numbers/);
    await expect(save("How can I pay?", "Pay to [UPI ID]")).rejects.toThrow(/Leave phone numbers/);
  });
  it("stops at the limit", async () => {
    for (let i = 0; i < MAX_ANSWERS; i++) await save(`Question about ${String.fromCharCode(97 + (i % 26))}${i > 25 ? "zz" : "q"}ueer things?`, "Yes");
    await expect(save("One more thing entirely?", "Yes")).rejects.toThrow(/up to 30/);
  });
  it("an edit can't make two answers to one question", async () => {
    await save("How long does delivery take?", "3–4 days");
    const other = await save("Can I pay by card?", "Yes");
    await expect(changeAnswer(db, business, other.id, { question: "How many days for delivery?", answer: "Yes" }, now)).rejects.toThrow(/already have an answer/);
  });
});

it("counts each person once, groups wordings, and asks again when an answer is retired", async () => {
  const at = now.toISOString();
  await logQuestions(db, business, leads[0], [{ question: "Do you deliver outside Tamil Nadu?", asked_at: at }, { question: "do you deliver outside tamil nadu", asked_at: at }]);
  await logQuestions(db, business, leads[0], [{ question: "Do you deliver outside Tamil Nadu?", asked_at: at }]);
  await logQuestions(db, business, leads[1], [{ question: `${leads[1].name.split(" ")[0]} asked: can you deliver outside Tamil Nadu?`, asked_at: at }, { question: "Matte or glossy?", asked_at: at }]);
  expect((await answerBook(db)).unanswered.map((u) => u.people)).toEqual([2, 1]);
  const fact = await save("Do you deliver outside Tamil Nadu?", "Yes, all over India");
  expect((await answerBook(db)).unanswered.map((u) => u.question)).toEqual(["Matte or glossy?"]);
  await changeAnswer(db, business, fact.id, { status: "retired" }, now);
  const book = await answerBook(db);
  expect([book.active.length, book.retired.length, book.unanswered[0].people]).toEqual([0, 1, 2]);
  await changeAnswer(db, business, fact.id, { status: "active" }, now);
  expect((await answerBook(db)).unanswered).toHaveLength(1);
});

it("a saved answer proves only itself to the Copilot", () => {
  const answers = [{ topic: "delivery" as const, question: "How long does delivery take?", answer: "3 to 4 days within the city" }];
  expect(checkAnswer("You tell people delivery takes 3 to 4 days within the city.", ["{}"], answers)).toBeNull();
  expect(checkAnswer("Call these 4 leads.", ["{}"], answers)).toMatch(/not in any tool result/);
});

it("the demo has four saved answers, and its open questions come from its own chats", async () => {
  const demo = demoBusinessStore(createDemoStore(now));
  const store = demo.db((await demo.find())!.id);
  const { active, unanswered } = await answerBook(store);
  expect(active).toHaveLength(4);
  expect(unanswered.length).toBeGreaterThan(0);
  const messages = await store.list("messages", { eq: { direction: "in" } });
  const asked = (pattern: RegExp) => new Set(messages.filter((m) => pattern.test(m.body)).map((m) => m.conversation_id)).size;
  for (const u of unanswered) expect(u.people, u.question).toBe(asked(/discount/i.test(u.question) ? /discount/i : /glossy/i));
});
