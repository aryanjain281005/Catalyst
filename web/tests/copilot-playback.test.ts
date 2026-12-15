import { describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import { converse } from "@/lib/llm";
import type { ChatProvider } from "@/lib/llm/providers";

// Two days' versions of one saved answer: the first quotes a number that no longer holds.
vi.mock("@/lib/llm/recorded", async (original) => ({
  ...(await original<typeof import("@/lib/llm/recorded")>()),
  findRecordings: () => ["Referrals bring 40% of orders.", "Referrals bring the most orders."].map((text) => ({
    key: "k", provider: "gemini", model: "m", latency_ms: 1, recorded_at: "2026-12-15T00:00:00Z", rejections: [], output: { text, calls: [] },
  })),
}));

const offline: ChatProvider = { name: "fake", model: () => "fake", available: () => false, chat: async () => ({ text: "", calls: [] }) };

describe("Copilot playback", () => {
  const db = async () => {
    const store = demoBusinessStore(createDemoStore(new Date("2026-12-15T01:00:00Z")));
    return store.db((await store.find())!.id);
  };
  const request = { system: "", messages: [], tools: [], about: ["Which channel brings orders?", "", 1], playback: "fallback" as const };

  it("plays the first saved version our check accepts", async () => {
    const reply = await converse(await db(), { ...request, accept: (r) => !/\d+%/.test(r.text) }, [offline]);
    expect(reply).toMatchObject({ text: "Referrals bring the most orders.", recorded: true });
  });

  it("plays the first version when nothing is checked, and none when every version is refused", async () => {
    expect((await converse(await db(), request, [offline])).text).toBe("Referrals bring 40% of orders.");
    await expect(converse(await db(), { ...request, accept: () => false }, [offline])).rejects.toThrow();
  });
});
