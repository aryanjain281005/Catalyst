import { createHash } from "node:crypto";
import type { z } from "zod";
import type { Db } from "@/lib/data/provider";
import { parseReply, providerSchema } from "./json";
import { findRecordings, isRecordedMode, NO_KEY, NOT_RECORDED, record as tape, recordingKey } from "./recorded";
import { Busy, PROVIDERS, type ChatMessage, type ChatProvider, type ChatReply, type Message, type Provider, type Quality, type ToolSpec } from "./providers";

const ATTEMPTS = 3;
/** Hosting stops a request at 60 seconds, so nothing new starts after this. */
const BUDGET_MS = 40_000;
const LONGEST_WAIT_MS = 8_000;
const TIMEOUT_MS: Record<Quality, number> = { fast: 15_000, smart: 40_000 };

/** A person is watching a chat, so switch provider sooner. Normal replies take 1 to 3 seconds. */
const CHAT_TIMEOUT_MS = 8_000;

export class AiUnavailable extends Error {}

export type Task<T> = {
  kind: string;
  /** What the request is about, in stable words. Finds a recorded answer when the demo has no key. */
  about?: (string | number)[];
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  quality?: Quality;
  agent?: string;
  runId?: string;
  /** Always ask again, for text a person may want a new version of. */
  fresh?: boolean;
  /** Extra rules in code. Return what is wrong, or null when the answer is fine. */
  check?: (value: T) => string | null;
};

/** Waits out one short traffic jam. A longer one is left to the next provider. */
async function patiently<T>(ask: () => Promise<T>) {
  try {
    return await ask();
  } catch (error) {
    if (!(error instanceof Busy) || error.waitMs > LONGEST_WAIT_MS) throw error;
    await new Promise((resolve) => setTimeout(resolve, error.waitMs));
    return ask();
  }
}

function withKeys<P extends { available(): boolean }>(providers: P[]) {
  const usable = providers.filter((p) => p.available());
  if (usable.length === 0) throw new AiUnavailable(isRecordedMode() ? NOT_RECORDED : NO_KEY);
  return usable;
}

/** One turn of a chat that may use tools. Falls back to the next provider in the middle of a chat if needed. */
export async function converse(db: Db, { about, ...request }: { system: string; messages: ChatMessage[]; tools: ToolSpec[]; about: (string | number)[] }, providers: ChatProvider[] = PROVIDERS): Promise<ChatReply> {
  const input_hash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const key = recordingKey("copilot", ...about);
  const [played] = providers.some((p) => p.available()) ? [] : findRecordings(key);
  if (played) {
    const { text, calls } = played.output as ChatReply;
    await db.insert("ai_generations", [{ kind: "copilot", provider: "recorded", model: played.model, input_hash, output: played.output, latency_ms: played.latency_ms, ok: true }]);
    // Call ids must be new each time, because the same recording can play twice in one chat.
    return { text, calls: calls.map((c) => ({ ...c, id: crypto.randomUUID() })) };
  }
  for (const provider of withKeys(providers)) {
    const started = Date.now();
    const record = (output: unknown, ok: boolean) => db.insert("ai_generations", [{
      kind: "copilot", provider: provider.name, model: provider.model("fast"), input_hash, output, latency_ms: Date.now() - started, ok,
    }]);
    try {
      const reply = await patiently(() => provider.chat({ ...request, signal: AbortSignal.timeout(CHAT_TIMEOUT_MS) }));
      if (!reply.text && reply.calls.length === 0) throw new Error("The reply was empty");
      await record({ text: reply.text, calls: reply.calls.map(({ name, args }) => ({ name, args })) }, true);
      tape({ key, provider: provider.name, model: provider.model("fast"), latency_ms: Date.now() - started, output: { text: reply.text, calls: reply.calls.map(({ id, name, args }) => ({ id, name, args })) } });
      return reply;
    } catch (error) {
      console.error(`${provider.name} failed on copilot`, error);
      await record(null, false);
    }
  }
  throw new AiUnavailable("The AI is busy right now. Wait a minute, then ask again.");
}

/**
 * Asks a model for JSON that matches a schema. Repeated questions come from the
 * saved answers. A bad reply is sent back with the problem explained, then
 * the next provider is tried. Every outcome is recorded in ai_generations.
 */
export async function generate<T>(db: Db, task: Task<T>, providers: Provider[] = PROVIDERS): Promise<T> {
  const { kind, about = [], schema, system, prompt, quality = "fast", agent = null, runId = null, fresh = false, check } = task;
  const accept = (text: string) => {
    const parsed = parseReply(text, schema);
    const problem = parsed.ok ? check?.(parsed.value) : null;
    return problem ? { ok: false as const, error: problem } : parsed;
  };
  const jsonSchema = providerSchema(schema);
  const input_hash = createHash("sha256").update(JSON.stringify([kind, system, prompt, jsonSchema])).digest("hex");

  const [saved] = fresh ? [] : await db.list("ai_generations", { eq: { kind, input_hash, ok: true }, limit: 1 });
  if (saved) {
    const reused = accept(JSON.stringify(saved.output));
    if (reused.ok) return reused.value;
  }

  const key = recordingKey(kind, agent, ...about);
  if (!providers.some((p) => p.available())) {
    for (const played of findRecordings(key)) {
      const reused = accept(JSON.stringify(played.output));
      if (!reused.ok) continue; // Recorded at another time of day, when the numbers were different.
      await db.insert("ai_generations", [{ kind, agent, run_id: runId, provider: "recorded", model: played.model, input_hash, output: reused.value, latency_ms: played.latency_ms, ok: true }]);
      return reused.value;
    }
  }
  const usable = withKeys(providers);

  const begun = Date.now();
  for (const provider of usable) {
    if (Date.now() - begun > BUDGET_MS) break;
    const started = Date.now();
    const messages: Message[] = [{ role: "user", text: prompt }];
    const record = (attempts: number, output: unknown, ok: boolean) =>
      db.insert("ai_generations", [{
        kind, agent, run_id: runId, provider: provider.name, model: provider.model(quality),
        input_hash, output, attempts, latency_ms: Date.now() - started, ok,
      }]);
    let attempt = 0;
    try {
      while (attempt < ATTEMPTS && Date.now() - begun < BUDGET_MS) {
        attempt++;
        const text = await patiently(() => provider.complete({ system, messages, schema: jsonSchema, quality, signal: AbortSignal.timeout(TIMEOUT_MS[quality]) }));
        const result = accept(text);
        if (result.ok) {
          await record(attempt, result.value, true);
          tape({ key, provider: provider.name, model: provider.model(quality), latency_ms: Date.now() - started, output: result.value });
          return result.value;
        }
        console.warn(`${provider.name} reply to ${kind}${agent ? `/${agent}` : ""} was sent back: ${result.error}`);
        messages.push({ role: "assistant", text }, { role: "user", text: `That reply can't be used. ${result.error}\nSend the corrected JSON only.` });
      }
      await record(attempt, null, false);
    } catch (error) {
      console.error(`${provider.name} failed on ${kind}`, error);
      await record(attempt, null, false);
    }
  }
  throw new AiUnavailable("The AI couldn't write this just now. Nothing was changed, so you can try again in a minute.");
}
