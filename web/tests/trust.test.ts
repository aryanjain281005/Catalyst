import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import { generate } from "@/lib/llm";
import type { Provider } from "@/lib/llm/providers";
import { proseProblem } from "@/lib/llm/prose";
import { aiChecks, OTHER, outcome, typeOf } from "@/lib/services/trust";

vi.spyOn(console, "warn").mockImplementation(() => {});
async function shop() {
  const store = demoBusinessStore(createDemoStore());
  const business = { ...(await store.find())!, is_demo: false };
  return { business, db: store.db(business.id) };
}
const says = (...replies: string[]): Provider => ({ name: "fake", model: () => "fake-1", available: () => true, complete: async () => replies.shift()! });
const task = { kind: "content_ad", schema: z.object({ text: z.string() }), system: "", prompt: "", fresh: true, check: ({ text }: { text: string }) => { const p = proseProblem(text, { prices: [299] }); return p && `The ad ${p}`; } };
const ad = (text: string) => JSON.stringify({ text });

describe("AI checks", () => {
  it("keep the reason for every refusal, and count broken rules but not bad formatting", async () => {
    const { db, business } = await shop();
    await generate(db, task, [says("oops", ad("Only ₹199"), ad("Only ₹299"))]);
    await expect(generate(db, task, [says(ad("50% off"), ad("50% off"), ad("50% off"))])).rejects.toThrow();
    const { caught, types, recent, recordings } = await aiChecks(db, business);
    expect(caught).toBe(4);
    expect(recordings).toBe(0);
    expect(types.map((t) => [t.type, t.count])).toEqual([["Discounts or free offers", 3], ["Prices nobody set", 1]]);
    const passed = recent.find((r) => r.ok)!;
    expect(passed).toMatchObject({ task: "Ad", attempts: 3, rejections: [{ kind: "format" }, { kind: "rule", reason: expect.stringContaining("₹199") }] });
    expect(recent.map(outcome).sort()).toEqual(["Passed after 2 corrections", "Refused, nothing shown"]);
  });

  it("show 50 at most, newest first", async () => {
    const { db, business } = await shop();
    await db.insert("ai_generations", Array.from({ length: 60 }, (_, i) => ({ kind: "copilot", provider: "a", model: "m", input_hash: "", ok: true, created_at: new Date(1e12 + i * 1000).toISOString() })));
    const { recent } = await aiChecks(db, business);
    expect(recent).toHaveLength(50);
    expect(recent[0].created_at > recent[49].created_at).toBe(true);
  });

  it.each([
    ["Only ₹1", "Prices nobody set"], ["Free shipping", "Discounts or free offers"], ["Yours in 2 days", "Promises not in your saved answers"], ["Data shows it works", "Claims without proof"],
    ["We noticed you", "Claims without proof"], ["See www.x.com", "Placeholders and links"], ["Hi [name]", "Placeholders and links"],
  ])("sort \"%s\" under %s", (text, type) => expect(typeOf(proseProblem(text, { prices: [] })!)).toBe(type));
  it("put the rest under one name", () => expect(typeOf("Write exactly 3 posts, not 2.")).toBe(OTHER));
});
