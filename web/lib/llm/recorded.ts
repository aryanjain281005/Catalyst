import type { Rejection } from "@/lib/data/types";
import recordings from "./recordings.json";
import { PROVIDERS } from "./providers";

/**
 * Real AI answers saved by `npm run record-ai`. They are played back only for
 * the sample business, when there is no key or every provider fails, and are
 * always labelled as recorded output. They pass the same checks as live answers.
 */
export type Recording = { key: string; provider: string; model: string; latency_ms: number; recorded_at: string; output: unknown; /** Missing on recordings made before refusals were logged. */ rejections?: Rejection[] };

export const isKeyless = () => !PROVIDERS.some((p) => p.available());

export const NO_KEY = "This AI feature needs a key. Add GEMINI_API_KEY or GROQ_API_KEY to web/.env.local, then try again.";
export { NOT_RECORDED } from "./examples";

export const recordingKey = (...parts: (string | number | null | undefined)[]) =>
  parts.map((p) => String(p ?? "").toLowerCase().replace(/\s+/g, " ").replace(/[.?!]+$/, "").trim()).join(" | ");

export const findRecordings = (key: string) => (recordings as Recording[]).filter((r) => r.key === key);

/** Every recording, for showing what our checks did while they were made. */
export const allRecordings = () => recordings as Recording[];

/** Whether a button will work: always with a key, and without one only if this request was recorded. */
export const canAnswer = (...parts: Parameters<typeof recordingKey>) => !isKeyless() || findRecordings(recordingKey(...parts)).length > 0;

// Filled only by the recording script.
let tape: Recording[] | null = null;
export const startTape = (): Recording[] => (tape = []);
export function record(recording: Omit<Recording, "recorded_at">): Recording {
  const entry = { ...recording, recorded_at: new Date().toISOString() };
  tape?.push(entry);
  return entry;
}
