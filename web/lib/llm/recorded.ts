import { isDemoMode } from "@/lib/env";
import recordings from "./recordings.json";
import { PROVIDERS } from "./providers";

/**
 * Real AI answers saved by `npm run record-ai`, so the demo shows AI features
 * without a key. Played back only in demo mode, only when there is no key, and
 * always labelled as recorded output. They pass the same checks as live answers.
 */
export type Recording = { key: string; provider: string; model: string; latency_ms: number; recorded_at: string; output: unknown };

export const isRecordedMode = () => isDemoMode() && !PROVIDERS.some((p) => p.available());

export const NO_KEY = "This AI feature needs a key. Add GEMINI_API_KEY or GROQ_API_KEY to web/.env.local, then try again.";
export { NOT_RECORDED } from "./examples";

export const recordingKey = (...parts: (string | number | null | undefined)[]) =>
  parts.map((p) => String(p ?? "").toLowerCase().replace(/\s+/g, " ").replace(/[.?!]+$/, "").trim()).join(" | ");

export const findRecordings = (key: string) => (isRecordedMode() ? (recordings as Recording[]).filter((r) => r.key === key) : []);

// Filled only by the recording script.
let tape: Recording[] | null = null;
export const startTape = (): Recording[] => (tape = []);
export const record = (recording: Omit<Recording, "recorded_at">) => tape?.push({ ...recording, recorded_at: new Date().toISOString() });
