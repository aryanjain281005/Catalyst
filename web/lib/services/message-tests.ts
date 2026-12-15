import { z } from "zod";
import type { Db } from "@/lib/data/provider";
import type { Business, FollowupMessage, Language, Lead, MessageTest, Version } from "@/lib/data/types";
import { Refused } from "@/lib/errors";
import { generate } from "@/lib/llm";
import { languageOf } from "@/lib/llm/language";
import { brandVoice, proseProblem, proseRules } from "@/lib/llm/prose";
import type { Provider } from "@/lib/llm/providers";
import { ENOUGH, fill, GOALS } from "@/lib/outreach";
import { chanceBetter } from "@/lib/scoring/chance";
import { isSent } from "@/lib/status";
import { withAnswers } from "./business-facts";

/** Two versions of one follow-up message. Leads are split evenly, and replies decide. */

export const CHANNELS = ["whatsapp", "email", "instagram", "linkedin"] as const;
export type Channel = (typeof CHANNELS)[number];
export const LENGTH: Record<Channel, number> = { whatsapp: 350, instagram: 350, linkedin: 450, email: 900 };

const words = z.object({
  subject: z.string().trim().max(200).default(""),
  body: z.string().trim().min(1, "Write both versions").max(900),
});
const about = { goal: z.enum(GOALS, "Choose a goal"), step: z.coerce.number<string | number>().int().min(1).max(4, "Choose a message from 1 to 4"), channel: z.enum(CHANNELS, "Choose a channel") };
export const testSchema = z.object({ ...about, a: words, b: words, created_by: z.enum(["user", "ai"]).default("user"), recorded: z.boolean().default(false) })
  .superRefine(({ a, b, channel }, ctx) => {
    const stop = (message: string) => ctx.addIssue({ code: "custom", message });
    if (a.body === b.body && a.subject === b.subject) stop("Both versions are the same. Change one of them.");
    for (const [name, v] of [["A", a], ["B", b]] as const) {
      if (v.body.length > LENGTH[channel]) stop(`Version ${name} is ${v.body.length} characters. Keep it under ${LENGTH[channel]}.`);
      if (channel === "email" && !v.subject) stop(`Version ${name} is an email and needs a subject.`);
      const other = `${v.subject} ${v.body}`.match(/\{(?!name\}|product\})[^}]*\}?/);
      if (other) stop(`Version ${name} has ${other[0]}. Only {name} and {product} are filled in.`);
    }
  });

const textOf = (test: MessageTest, version: Version) => (version === "a" ? { subject: test.subject_a, body: test.body_a } : { subject: test.subject_b, body: test.body_b });

// --- Splitting ------------------------------------------------------------

/** The version fewer leads have. When it is level, a coin decides, so the order of drafting can't favour one. */
export function nextVersion(messages: Pick<FollowupMessage, "version" | "status">[], random = Math.random): Version {
  const count = (v: Version) => messages.filter((m) => m.version === v && m.status !== "cancelled").length;
  const lead = count("a") - count("b");
  return lead === 0 ? (random() < 0.5 ? "a" : "b") : lead > 0 ? "b" : "a";
}

type Fixed = { step: number; channel: Channel; subject: string; body: string; created_by: MessageTest["created_by"]; recorded: boolean } & ({ test_id: string; version: Version } | { test_id: null; version: null });

/** The message a running test, or the winner of an earlier one, puts into a new draft. */
export async function testedMessage(db: Db, lead: Lead, plan: { goal: string; count: number; channels: Channel[]; language: Language }): Promise<Fixed | null> {
  const tests = (await db.list("message_tests", { eq: { goal: plan.goal }, order: { by: "created_at", ascending: false } }))
    .filter((t) => t.step <= plan.count && plan.channels.includes(t.channel) && (t.status === "running" || t.winner) && languageOf(t.body_a) === plan.language);
  const test = tests.find((t) => t.status === "running") ?? tests[0];
  if (!test) return null;
  const filled = (version: Version) => {
    const { subject, body } = textOf(test, version);
    return { step: test.step, channel: test.channel, subject: fill(subject ?? "", lead), body: fill(body, lead), created_by: test.created_by, recorded: test.recorded };
  };
  if (test.status === "ended") return { ...filled(test.winner!), test_id: null, version: null };
  const messages = await db.list("followup_messages", { eq: { test_id: test.id } });
  // Drafting again for the same lead must not change their side.
  const before = messages.find((m) => m.lead_id === lead.id && m.version);
  const version = before?.version ?? nextVersion(messages);
  return { ...filled(version), test_id: test.id, version };
}

// --- Counting -------------------------------------------------------------

export function countReplies(messages: Pick<FollowupMessage, "version" | "status">[]) {
  const side = (v: Version) => {
    const sent = messages.filter((m) => m.version === v && (isSent(m) || m.status === "replied"));
    const replied = sent.filter((m) => m.status === "replied").length;
    return { sent: sent.length, replied, rate: sent.length ? Math.round((replied / sent.length) * 100) : null };
  };
  const [a, b] = [side("a"), side("b")];
  const total = a.sent + b.sent;
  const gap = a.sent && b.sent ? a.replied / a.sent - b.replied / b.sent : 0;
  const better: Version | null = total < ENOUGH || gap === 0 ? null : gap > 0 ? "a" : "b";
  const [win, lose] = better === "a" ? [a, b] : [b, a];
  return { a, b, total, better, /** Out of 100: how likely the better one really is better, and not just lucky. */ chance: better && Math.round(chanceBetter(win, lose) * 100) };
}

export async function listTests(db: Db) {
  const tests = await db.list("message_tests", { order: { by: "created_at", ascending: false } });
  const messages = tests.length ? await db.list("followup_messages", { in: { test_id: tests.map((t) => t.id) } }) : [];
  return tests.map((t) => ({ ...t, ...countReplies(messages.filter((m) => m.test_id === t.id)) }));
}
export type TestView = Awaited<ReturnType<typeof listTests>>[number];

// --- Changing -------------------------------------------------------------

export async function createTest(db: Db, { a, b, ...rest }: z.output<typeof testSchema>) {
  const running = await db.list("message_tests", { eq: { goal: rest.goal, step: rest.step, status: "running" } });
  if (running.length) throw new Refused("A test for this message is already running. End it first.");
  const email = rest.channel === "email";
  const [test] = await db.insert("message_tests", [{ ...rest, body_a: a.body, body_b: b.body, subject_a: email ? a.subject : null, subject_b: email ? b.subject : null }]);
  return test;
}

export const testActionSchema = z.object({ action: z.literal("end"), winner: z.enum(["a", "b"]).nullable() });
/** Ends a test. With a winner, every new draft for that message uses it. */
export async function endTest(db: Db, id: string, { winner }: z.infer<typeof testActionSchema>) {
  if (!(await db.get("message_tests", id))) return null;
  return db.update("message_tests", id, { status: "ended", winner });
}
export async function deleteTest(db: Db, id: string) {
  if (!(await db.get("message_tests", id))) return null;
  await db.remove("message_tests", id);
  return { deleted: true };
}

// --- Writing --------------------------------------------------------------

export const versionsSchema = z.object(about);
/** Two versions that try different ideas, so the result teaches something. */
export async function writeVersions(db: Db, profile: Business, { goal, step, channel }: z.output<typeof versionsSchema>, providers?: Provider[]) {
  const business = await withAnswers(db, profile);
  const language = business.language;
  const piece = z.object({ idea: z.string().min(1).max(80).describe("What this version tries, in plain English"), subject: z.string().max(90).describe("Email subject. Empty for the others."), body: z.string().min(1).max(900) });
  const { value, recorded } = await generate(db, {
    kind: "message_versions", sample: business.is_demo, about: [goal, step, channel, ...(language === "english" ? [] : [language])], fresh: true,
    schema: z.object({ a: piece, b: piece }),
    system: [
      "You write two versions of one follow-up message, so a small business can see which gets more replies.",
      brandVoice(business, language),
      "The versions must try clearly different ideas, such as a question against an offer to help. Keep everything else alike: length, tone and the facts.",
      "The message goes to many leads. Write {name} for their first name, and {product} for what they asked about. Start each version with a greeting and {name}. Use no other blanks.",
      "No price and no product names, because {product} is different for everyone. {product} can be one thing or many, so write around it: \"your {product}\".",
      channel === "email" ? "Email: under 90 words, a specific subject, signed with the business name." : "1 or 2 short sentences.",
      "End with one easy question. Never guilt-trip, invent urgency or promise an answer later.",
    ].join("\n"),
    prompt: `Goal: ${goal}\nThis is message ${step} of the follow-up${step > 1 ? ". They haven't answered the earlier ones" : ""}.\nChannel: ${channel}`,
    check: (v) => {
      const parsed = testSchema.safeParse({ goal, step, channel, a: v.a, b: v.b });
      if (!parsed.success) return parsed.error.issues[0].message;
      for (const [name, { subject, body }] of [["A", v.a], ["B", v.b]] as const) {
        if (!body.includes("{name}")) return `Version ${name} doesn't greet the lead with {name}.`;
        const problem = proseProblem(fill(`${subject} ${body}`, { name: "Asha", interest: business.products[0].name }), { ...proseRules(business, language), prices: [] });
        if (problem) return `Version ${name} ${problem}`;
      }
      return null;
    },
  }, providers);
  return { ...value, recorded };
}
