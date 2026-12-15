import { createHash } from "node:crypto";
import type { z } from "zod";
import type { Db } from "@/lib/data/provider";
import type { Rejection } from "@/lib/data/types";
import { startClock } from "./clock";
import { parseReply, providerSchema } from "./json";
import { findRecordings, NO_KEY, NOT_RECORDED, record as tape, recordingKey } from "./recorded";
import { PROVIDERS, type ChatMessage, type ChatProvider, type ChatReply, type Message, type Provider, type ToolSpec } from "./providers";

const ATTEMPTS = 3;
/** Hosting stops a request at 60 seconds. One task, with every retry and provider, ends before this. */
const BUDGET_MS = 40_000;
const TIMEOUT_MS = 15_000;

/** A person is watching a chat, so switch provider sooner. Normal replies take 1 to 3 seconds. */
const CHAT_TIMEOUT_MS = 8_000;
const CHAT_BUDGET_MS = 28_000;

export class AiUnavailable extends Error {}

export type Task<T> = {
  kind: string;
  /** What the request is about, in stable words. Finds a recorded answer. */
  about?: (string | number)[];
  /** True for the sample business. Only then may a recorded answer step in. */
  sample?: boolean;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  agent?: string;
  runId?: string;
  /** Always ask again, for text a person may want a new version of. */
  fresh?: boolean;
  /** Extra rules in code. Return what is wrong, or null when the answer is fine. */
  check?: (value: T) => string | null;
  /**
   * For answers made of separate parts. Once the model has had a chance to correct itself, this may
   * leave out the parts that are still wrong, with the reason for each. Null means nothing can be kept.
   */
  salvage?: (value: T) => { value: T; reasons: string[] } | null;
};

const caught = (rejections: Rejection[]) => rejections.filter((r) => r.kind === "rule").length;

function withKeys<P extends { available(): boolean }>(providers: P[], sample: boolean) {
  const usable = providers.filter((p) => p.available());
  if (usable.length === 0) throw new AiUnavailable(sample ? NOT_RECORDED : NO_KEY);
  return usable;
}

/** When a chat may use a recording: not at all, if every provider fails, or straight away because it already started on one. */
export type Playback = "never" | "fallback" | "first";

/** One turn of a chat that may use tools. Falls back to the next provider in the middle of a chat if needed. */
export async function converse(
  db: Db, { about, playback = "never", accept = () => true, ...request }: {
    system: string; messages: ChatMessage[]; tools: ToolSpec[]; about: (string | number)[]; playback?: Playback;
    /** Which saved replies may be played here: one day's numbers can be wrong on another day. */
    accept?: (reply: Pick<ChatReply, "text" | "calls">) => boolean;
  },
  providers: ChatProvider[] = PROVIDERS,
): Promise<ChatReply & { recorded: boolean; reject: (reason: string) => Promise<void> }> {
  const input_hash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const key = recordingKey("copilot", ...about);
  /** Notes why our code refused this answer, so the owner can see it on the AI checks page. */
  const refuse = async (id: string, reason: string, entry?: { rejections?: Rejection[] }) => {
    const rejections: Rejection[] = [{ kind: "rule", reason }];
    if (entry) entry.rejections = rejections;
    await db.update("ai_generations", id, { rejections, caught: 1 });
  };
  const play = async () => {
    const played = playback === "never" ? undefined : findRecordings(key).find((r) => accept(r.output as ChatReply));
    if (!played) return null;
    const { text, calls } = played.output as ChatReply;
    const rejections = played.rejections ?? [];
    const [row] = await db.insert("ai_generations", [{ kind: "copilot", provider: "recorded", model: played.model, input_hash, output: played.output, latency_ms: played.latency_ms, ok: true, rejections, caught: caught(rejections) }]);
    // Call ids must be new each time, because the same recording can play twice in one chat.
    return { text, calls: calls.map((c) => ({ ...c, id: crypto.randomUUID() })), recorded: true, reject: (reason: string) => refuse(row.id, reason) };
  };
  const early = playback === "first" || !providers.some((p) => p.available()) ? await play() : null;
  if (early) return early;
  const usable = withKeys(providers, playback !== "never");
  const clock = startClock(CHAT_BUDGET_MS);
  for (const provider of usable) {
    if (!clock.hasTime()) break;
    const started = Date.now();
    const record = (output: unknown, ok: boolean) => db.insert("ai_generations", [{
      kind: "copilot", provider: provider.name, model: provider.model(), input_hash, output, latency_ms: Date.now() - started, ok,
    }]);
    try {
      const reply = await clock.ask((signal) => provider.chat({ ...request, signal }), CHAT_TIMEOUT_MS);
      if (!reply.text && reply.calls.length === 0) throw new Error("The reply was empty");
      const [row] = await record({ text: reply.text, calls: reply.calls.map(({ name, args }) => ({ name, args })) }, true);
      const entry = tape({ key, provider: provider.name, model: provider.model(), latency_ms: Date.now() - started, output: { text: reply.text, calls: reply.calls.map(({ id, name, args }) => ({ id, name, args })) }, rejections: [] });
      return { ...reply, recorded: false, reject: (reason: string) => refuse(row.id, reason, entry) };
    } catch (error) {
      console.error(`${provider.name} failed on copilot`, error);
      await record(null, false);
    }
  }
  const late = await play();
  if (late) return late;
  throw new AiUnavailable("The AI is busy right now. Wait a minute, then ask again.");
}

/**
 * Asks a model for JSON that matches a schema. Repeated questions come from the
 * saved answers. A bad reply is sent back with the problem explained, then
 * the next provider is tried. Every outcome is recorded in ai_generations.
 * `recorded` is true when the answer is a saved one from an earlier run.
 */
export async function generate<T>(db: Db, task: Task<T>, providers: Provider[] = PROVIDERS): Promise<{ value: T; recorded: boolean }> {
  const { kind, about = [], sample = false, schema, system, prompt, agent = null, runId = null, fresh = false, check, salvage } = task;
  const accept = (text: string) => {
    const parsed = parseReply(text, schema);
    const problem = parsed.ok ? check?.(parsed.value) : null;
    if (problem) return { ok: false as const, error: problem, kind: "rule" as const };
    return parsed.ok ? parsed : { ...parsed, kind: "format" as const };
  };
  const jsonSchema = providerSchema(schema);
  const input_hash = createHash("sha256").update(JSON.stringify([kind, system, prompt, jsonSchema])).digest("hex");

  const [saved] = fresh ? [] : await db.list("ai_generations", { eq: { kind, input_hash, ok: true }, limit: 1 });
  const keyless = !providers.some((p) => p.available());
  // A recording that stepped in once shouldn't keep a live answer away later.
  if (saved && (keyless || saved.provider !== "recorded")) {
    const reused = accept(JSON.stringify(saved.output));
    if (reused.ok) return { value: reused.value, recorded: saved.provider === "recorded" };
  }

  const key = recordingKey(kind, agent, ...about);
  const play = async () => {
    for (const played of sample ? findRecordings(key) : []) {
      const reused = accept(JSON.stringify(played.output));
      if (!reused.ok) continue; // Recorded at another time of day, when the numbers were different.
      await db.insert("ai_generations", [{ kind, agent, run_id: runId, provider: "recorded", model: played.model, input_hash, output: reused.value, latency_ms: played.latency_ms, ok: true,
        attempts: 1 + (played.rejections?.length ?? 0), rejections: played.rejections ?? [], caught: caught(played.rejections ?? []),
      }]);
      return { value: reused.value, recorded: true };
    }
    return null;
  };
  const early = keyless ? await play() : null;
  if (early) return early;
  const usable = withKeys(providers, sample);

  const clock = startClock(BUDGET_MS);
  for (const provider of usable) {
    if (!clock.hasTime()) break;
    const started = Date.now();
    const messages: Message[] = [{ role: "user", text: prompt }];
    const rejections: Rejection[] = [];
    const record = (attempts: number, output: unknown, ok: boolean) =>
      db.insert("ai_generations", [{
        rejections, caught: caught(rejections),
        kind, agent, run_id: runId, provider: provider.name, model: provider.model(),
        input_hash, output, attempts, latency_ms: Date.now() - started, ok,
      }]);
    let attempt = 0;
    try {
      while (attempt < ATTEMPTS && clock.hasTime()) {
        attempt++;
        const text = await clock.ask((signal) => provider.complete({ system, messages, schema: jsonSchema, signal }), TIMEOUT_MS);
        let result = accept(text);
        if (!result.ok && result.kind === "rule" && attempt > 1 && salvage) {
          const parsed = parseReply(text, schema);
          const kept = parsed.ok ? salvage(parsed.value) : null;
          // What is kept must still pass every check.
          if (kept && !check?.(kept.value)) {
            rejections.push(...kept.reasons.map((reason) => ({ kind: "rule" as const, reason: reason.slice(0, 500) })));
            result = { ok: true, value: kept.value };
          }
        }
        if (result.ok) {
          await record(attempt, result.value, true);
          tape({ key, provider: provider.name, model: provider.model(), latency_ms: Date.now() - started, output: result.value, rejections });
          return { value: result.value, recorded: false };
        }
        rejections.push({ kind: result.kind, reason: result.error.slice(0, 500) });
        console.warn(`${provider.name} reply to ${kind}${agent ? `/${agent}` : ""} was sent back: ${result.error}`);
        messages.push({ role: "assistant", text }, { role: "user", text: `That reply can't be used. ${result.error}\nSend the corrected JSON only.` });
      }
      await record(attempt, null, false);
    } catch (error) {
      console.error(`${provider.name} failed on ${kind}`, error);
      await record(attempt, null, false);
    }
  }
  const late = await play();
  if (late) return late;
  throw new AiUnavailable("The AI couldn't write this just now. Nothing was changed, so you can try again in a minute.");
}
