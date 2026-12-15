import { z } from "zod";
import { CONTACT } from "@/lib/chat-import/contacts";
import type { Db } from "@/lib/data/provider";
import { ANSWER_TOPICS, type Business, type BusinessFact } from "@/lib/data/types";
import { Refused } from "@/lib/errors";
import { normalizeQuestion, topicOf } from "@/lib/llm/answers";
import type { Shop } from "@/lib/llm/prose";

/** Every answer goes into every writing prompt, so there can't be too many. */
export const MAX_ANSWERS = 30;

export const answerSchema = z.object({
  question: z.string().trim().min(3, "Write the question customers ask").max(200, "Keep the question under 200 characters"),
  answer: z.string().trim().min(1, "Write your answer").max(300, "Keep the answer under 300 characters"),
  topic: z.enum(ANSWER_TOPICS, "Choose a topic").optional(),
});
export const changeAnswerSchema = z.union([answerSchema, z.object({ status: z.enum(["active", "retired"]) })]);

/** Names that don't change what a question is about: the people, the products and the shop. */
const keyOf = (business: Business, question: string, names: string[] = []) =>
  normalizeQuestion(question, [...names, business.name, ...business.products.map((p) => p.name)]) || question.toLowerCase().trim();

export const activeAnswers = (db: Db) => db.list("business_facts", { eq: { status: "active" }, order: { by: "created_at" } });

/** The business as the AI writers need it: with everything the owner has told customers. */
export const withAnswers = async (db: Db, business: Business): Promise<Shop> => ({ ...business, answers: await activeAnswers(db) });

/** The saved answer to a question, however it is worded, or null. */
export function answerTo(business: Business, answers: Pick<BusinessFact, "normalized" | "answer" | "question">[], question: string, names: string[] = []) {
  const key = keyOf(business, question, names);
  return answers.find((a) => a.normalized === key) ?? null;
}

function clean({ question, answer, topic }: z.output<typeof answerSchema>) {
  // Saved answers are sent to AI services, and contact details never are.
  for (const text of [question, answer]) {
    if (Object.values(CONTACT).some((r) => text.search(r) >= 0) || /\[(phone number|email|UPI ID)\]/.test(text)) throw new Refused("Leave phone numbers, email addresses and UPI IDs out. Saved answers are shown to the AI.");
  }
  return { question, answer, topic: topic ?? topicOf(question) };
}

/** Links logged questions to the answer that now covers them, and frees those it no longer covers. */
async function relink(db: Db, fact: BusinessFact) {
  const rows = await db.list("open_question_log", { eq: { normalized: fact.normalized } });
  const before = await db.list("open_question_log", { eq: { answered_fact_id: fact.id } });
  const covers = fact.status === "active";
  await Promise.all([
    ...rows.filter((r) => covers && !r.answered_fact_id).map((r) => db.update("open_question_log", r.id, { answered_fact_id: fact.id })),
    ...before.filter((r) => !covers || r.normalized !== fact.normalized).map((r) => db.update("open_question_log", r.id, { answered_fact_id: null })),
  ]);
}

/** Saves an answer. The same question asked in other words gets the new answer, so there are never two. */
export async function saveAnswer(db: Db, business: Business, input: z.output<typeof answerSchema>, { source = "owner" as BusinessFact["source"], evidence_message_id = null as string | null, names = [] as string[] } = {}, now = new Date()) {
  const values = { ...clean(input), normalized: keyOf(business, input.question, names), source, evidence_message_id, updated_at: now.toISOString() };
  const all = await db.list("business_facts");
  const same = all.find((f) => f.normalized === values.normalized);
  if (!same && all.filter((f) => f.status === "active").length >= MAX_ANSWERS) throw new Refused(`You can save up to ${MAX_ANSWERS} answers. Stop using one you no longer need first.`);
  const fact = same ? (await db.update("business_facts", same.id, { ...values, question: same.question, status: "active" }))! : (await db.insert("business_facts", [{ ...values, status: "active" }]))[0];
  await relink(db, fact);
  return fact;
}

export async function changeAnswer(db: Db, business: Business, id: string, input: z.output<typeof changeAnswerSchema>, now = new Date()) {
  const fact = await db.get("business_facts", id);
  if (!fact) return null;
  const updated_at = now.toISOString();
  if ("status" in input) {
    if (input.status === "active" && fact.status !== "active" && (await activeAnswers(db)).length >= MAX_ANSWERS) throw new Refused(`You can save up to ${MAX_ANSWERS} answers.`);
    const next = await db.update("business_facts", id, { status: input.status, updated_at });
    if (next) await relink(db, next);
    return next;
  }
  const values = clean(input);
  const normalized = keyOf(business, input.question);
  if ((await db.list("business_facts", { eq: { normalized } })).some((f) => f.id !== id)) throw new Refused("You already have an answer to that question. Change that one instead.");
  const next = await db.update("business_facts", id, { ...values, normalized, updated_at });
  if (next) await relink(db, next);
  return next;
}

/** Remembers what a lead asked that nobody has answered yet. Each lead counts once per question. */
export async function logQuestions(db: Db, business: Business, lead: { id: string; name: string }, questions: { question: string; asked_at: string }[]) {
  if (questions.length === 0) return;
  const before = await db.list("open_question_log", { eq: { lead_id: lead.id } });
  const answers = await activeAnswers(db);
  const rows = questions.map(({ question, asked_at }) => ({ lead_id: lead.id, question: question.slice(0, 200), normalized: keyOf(business, question, [lead.name]), asked_at }))
    .filter((r, i, all) => all.findIndex((x) => x.normalized === r.normalized) === i && !before.some((b) => b.normalized === r.normalized))
    .map((r) => ({ ...r, answered_fact_id: answers.find((a) => a.normalized === r.normalized)?.id ?? null }));
  if (rows.length) await db.insert("open_question_log", rows);
}

export type Unanswered = { question: string; people: number; last: string };

/** Everything the profile shows: the saved answers, and the questions that still need one, most asked first. */
export async function answerBook(db: Db) {
  const [facts, open] = await Promise.all([
    db.list("business_facts", { order: { by: "created_at" } }),
    db.list("open_question_log", { eq: { answered_fact_id: null }, order: { by: "asked_at", ascending: false } }),
  ]);
  const unanswered: Unanswered[] = [...Map.groupBy(open, (q) => q.normalized).values()]
    .map((rows) => ({ question: rows[0].question, people: new Set(rows.map((r) => r.lead_id)).size, last: rows[0].asked_at }))
    .sort((a, b) => b.people - a.people || b.last.localeCompare(a.last));
  return { active: facts.filter((f) => f.status === "active"), retired: facts.filter((f) => f.status === "retired"), unanswered };
}
