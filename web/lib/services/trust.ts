import type { Db } from "@/lib/data/provider";
import type { AiGeneration, Business, Rejection } from "@/lib/data/types";
import { label } from "@/lib/format";
import { allRecordings } from "@/lib/llm/recorded";

const TASKS: Record<string, string> = {
  lead_explanation: "Lead explanation", followup_sequence: "Follow-ups", weekly_insights: "Weekly summary", caption_suggestions: "Caption ideas", poster_brief: "Poster brief", message_versions: "Two versions",
  copilot: "Copilot answer", chat_intake: "Pasted chat", chat_facts: "Chat reader", content_social: "Social posts", content_email: "Email", content_blog: "Blog post", content_ad: "Ad",
};
export const taskName = (kind: string, agent: string | null) => (agent ? `Campaign ${agent}` : TASKS[kind] ?? label(kind));

/** What a refusal was about. The first match wins, and the order goes from most to least serious. */
const TYPES: [string, RegExp][] = [
  ["Prices nobody set", /not one of the given prices|a price in words/],
  ["Discounts or free offers", /discount or something free/],
  ["Promises not in your saved answers", /delivery time|saved answers|already answered|payment term|promises an answer later/],
  ["Claims without proof", /claims evidence|said you sent|watching what people did|no website data/],
  ["Details that don't exist", /is not in (the chat|that message|any|that fact|the facts)|is before the message|written by the (shop|customer)|[Tt]here is no (fact|phone|email|message)|not on the product list|uses the number/],
  ["Wrong language", /not in Hindi|in English\.|Devanagari|Hindi script/],
  ["Guessed gender", /they\/them/],
  ["Placeholders and links", /placeholder|contains a link/],
];
export const OTHER = "Too long, repeated or off the brief";
export const typeOf = (reason: string) => TYPES.find(([, test]) => test.test(reason))?.[0] ?? OTHER;

type Check = Pick<AiGeneration, "id" | "provider" | "model" | "attempts" | "latency_ms" | "ok" | "created_at" | "rejections"> & { task: string };
const SHOWN = 50;

/** What our code did to AI answers before anyone read them. */
export async function aiChecks(db: Db, business: Business) {
  const [recent, refused] = await Promise.all([
    db.list("ai_generations", { order: { by: "created_at", ascending: false }, limit: SHOWN }),
    db.list("ai_generations", { gte: { caught: 1 } }),
  ]);
  // Every playback repeats the refusals of its recording, so those are counted once, from the recordings themselves.
  const live = refused.filter((g) => g.provider !== "recorded").map((g) => ({ task: taskName(g.kind, g.agent), rejections: g.rejections }));
  const made = !business.is_demo ? [] : allRecordings().filter((r) => r.rejections).map((r) => {
    const [kind, agent] = r.key.split(" | ");
    return { task: taskName(kind, kind === "campaign" ? agent : null), rejections: r.rejections! };
  });
  const caught = [...live, ...made].flatMap(({ task, rejections }) => rejections.filter((r) => r.kind === "rule").map((r) => ({ task, reason: r.reason, type: typeOf(r.reason) })));
  const types = [...Map.groupBy(caught, (c) => c.type)].map(([type, all]) => ({ type, count: all.length, example: all[0] }))
    .sort((a, b) => Number(a.type === OTHER) - Number(b.type === OTHER) || b.count - a.count);
  return {
    caught: caught.length, types,
    /** Demo recordings whose refusals were logged, or 0 for a real business. */
    recordings: made.length,
    recent: recent.map(({ id, kind, agent, provider, model, attempts, latency_ms, ok, created_at, rejections }): Check =>
      ({ id, task: taskName(kind, agent), provider, model, attempts, latency_ms, ok, created_at, rejections })),
  };
}

/** One line per row of the log. */
export function outcome({ ok, provider, rejections }: { ok: boolean; provider: string; rejections: Rejection[] }) {
  if (!ok) return rejections.length ? "Refused, nothing shown" : "The AI didn't answer";
  if (rejections.length) return `Passed after ${rejections.length} ${rejections.length === 1 ? "correction" : "corrections"}`;
  return provider === "recorded" ? "Passed again on playback" : "Passed first time";
}
