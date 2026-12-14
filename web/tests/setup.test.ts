import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import { checkEnv, isDemoMode } from "@/lib/env";
import { TooMany } from "@/lib/errors";
import { AI_PER_MINUTE, allowGuest, GUESTS_PER_HOUR, limitAi } from "@/lib/limits";
import { fetchFitScores } from "@/lib/ml/client";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("settings", () => {
  it("never falls back to sample data when Supabase isn't set up", () => {
    vi.stubEnv("APP_MODE", "");
    vi.stubEnv("SUPABASE_URL", "https://x.test");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
    expect(isDemoMode()).toBe(false);
    expect(checkEnv).toThrow(/SUPABASE_PUBLISHABLE_KEY.*npm run demo/);
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "x");
    expect(checkEnv).not.toThrow();
  });
  it("needs nothing in demo mode", () => {
    vi.stubEnv("APP_MODE", "demo");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
    expect(isDemoMode()).toBe(true);
    expect(checkEnv).not.toThrow();
  });
});

describe("limits", () => {
  it("stops a network after too many guest demos, and lets it in again an hour later", () => {
    const at = Date.now();
    for (let i = 0; i < GUESTS_PER_HOUR; i++) expect(allowGuest("1.1.1.1", at + i)).toBe(true);
    expect(allowGuest("1.1.1.1", at + 100)).toBe(false);
    expect(allowGuest("2.2.2.2", at + 100)).toBe(true);
    expect(allowGuest("1.1.1.1", at + 3_700_000)).toBe(true);
  });

  it("stops a business after too many AI calls in a minute, not counting recordings", async () => {
    const db = demoBusinessStore(createDemoStore()).db("b");
    const now = new Date();
    const calls = (n: number, provider: string, created_at = now.toISOString()) =>
      db.insert("ai_generations", Array.from({ length: n }, () => ({ kind: "x", provider, model: "m", input_hash: "h", ok: true, created_at })));
    await calls(100, "recorded");
    await calls(100, "gemini", new Date(now.getTime() - 61_000).toISOString());
    await calls(AI_PER_MINUTE - 1, "gemini");
    await expect(limitAi(db, now)).resolves.toBeUndefined();
    await calls(1, "groq");
    await expect(limitAi(db, now)).rejects.toThrow(TooMany);
  });
});

it("sends the service key to the scoring service only when there is one", async () => {
  const fetched = vi.fn(async () => Response.json({ model_version: "v", scores: [] }));
  vi.stubGlobal("fetch", fetched);
  const headers = () => (fetched.mock.lastCall as unknown as [string, { headers: Record<string, string> }])[1].headers;
  const lead = { id: "1", source: "whatsapp" as const, visits: null, time_on_site: null, pages_per_visit: null, do_not_email: false };
  vi.stubEnv("ML_SERVICE_KEY", "a-test-key");
  await fetchFitScores([lead]);
  expect(headers()["x-service-key"]).toBe("a-test-key");
  vi.stubEnv("ML_SERVICE_KEY", "");
  await fetchFitScores([lead]);
  expect(headers()).not.toHaveProperty("x-service-key");
});
