import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { AiUnavailable, converse, generate } from "@/lib/llm";
import { finishBy } from "@/lib/llm/clock";
import { parseReply, providerSchema } from "@/lib/llm/json";
import { Busy, type Provider, joinParts } from "@/lib/llm/providers";

const schema = z.object({ title: z.string().max(10), tags: z.array(z.string()).min(1) });
const good = JSON.stringify({ title: "Hello", tags: ["a"] });

describe("parseReply", () => {
  it("reads plain JSON", () => expect(parseReply(good, schema)).toEqual({ ok: true, value: { title: "Hello", tags: ["a"] } }));
  it("reads JSON inside code fences and chatter", () =>
    expect(parseReply(`Sure!\n\`\`\`json\n${good}\n\`\`\`\nAnything else?`, schema).ok).toBe(true));
  it.each([
    ["no JSON", "I can't do that", /no JSON/],
    ["broken JSON", '{"title": "Hel', /no JSON|not valid/],
    ["trailing comma", '{"title": "Hi", "tags": ["a"],}', /not valid/],
    ["a missing field", '{"title": "Hi"}', /tags/],
    ["a broken length rule", '{"title": "Far too long a title", "tags": ["a"]}', /title/],
    ["an empty reply", "", /no JSON/],
  ])("explains %s", (_, text, message) => {
    const result = parseReply(text, schema);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(message);
  });
});

describe("providerSchema", () => {
  it("removes rules providers reject but keeps the shape, even for a field named like a rule", () => {
    const json = JSON.stringify(providerSchema(z.object({ title: z.string().max(10), format: z.enum(["a", "b"]) })));
    expect(json).not.toMatch(/maxLength|\$schema/);
    expect(json).toContain("At most 10 characters.");
    expect(json).toContain('"format":{"type":"string","enum":["a","b"]}');
    expect(json).toContain('"additionalProperties":false');
  });
});

let db: Db;
beforeEach(() => {
  db = demoBusinessStore(createDemoStore()).db("b");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
const provider = (name: string, ...replies: (string | Error)[]) => {
  const complete = vi.fn(async () => {
    const next = replies.shift();
    if (next === undefined || next instanceof Error) throw next ?? new Error("no more replies");
    return next;
  });
  return { name, model: () => `${name}-model`, available: () => true, complete } satisfies Provider;
};
const task = { kind: "test", schema, system: "s", prompt: "p" };

describe("generate", () => {
  it("sends a bad reply back with the reason", async () => {
    const a = provider("a", "nope", good);
    expect((await generate(db, task, [a])).value).toEqual(JSON.parse(good));
    const second = (a.complete.mock.calls as unknown as [{ messages: { text: string }[] }][])[1][0];
    expect(second.messages.at(-1)!.text).toContain("no JSON");
  });

  it("moves to the next provider after an error or three bad replies", async () => {
    const down = provider("down", new Error("HTTP 429"));
    const bad = provider("bad", "{}", "{}", "{}");
    expect((await generate(db, task, [down, bad, provider("ok", good)])).value).toEqual(JSON.parse(good));
    const log = await db.list("ai_generations");
    expect(log.map((g) => [g.provider, g.ok])).toEqual([["down", false], ["bad", false], ["ok", true]]);
  });

  it("waits out a short jam, but not a long one", async () => {
    const jam = provider("jam", new Busy("503", 1), good);
    expect((await generate(db, task, [jam])).value).toEqual(JSON.parse(good));
    const stuck = provider("stuck", new Busy("429", 60_000), good);
    const next = provider("next", good);
    await generate(db, { ...task, prompt: "other" }, [stuck, next]);
    expect([stuck.complete.mock.calls.length, next.complete.mock.calls.length]).toEqual([1, 1]);
  });

  it("reuses a saved answer instead of asking again", async () => {
    const a = provider("a", good);
    await generate(db, task, [a]);
    await generate(db, task, [a]);
    expect(a.complete).toHaveBeenCalledTimes(1);
  });

  it("applies extra checks", async () => {
    const a = provider("a", good, JSON.stringify({ title: "Bye", tags: ["a"] }));
    expect((await generate(db, { ...task, check: (v) => (v.title === "Hello" ? "Do not say hello" : null) }, [a])).value).toMatchObject({ title: "Bye" });
  });

  it("gives a clear error when there is no key or nothing works", async () => {
    await expect(generate(db, task, [])).rejects.toThrow(/GEMINI_API_KEY or GROQ_API_KEY/);
    await expect(generate(db, task, [provider("a", new Error("down"))])).rejects.toBeInstanceOf(AiUnavailable);
  });
});

describe("the time limit", () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date("2026-12-14T06:30:00Z") }); });
  afterEach(() => { vi.useRealTimers(); });
  /** Answers after `seconds`, and ignores being told to stop, as a stuck connection can. */
  const slow = (name: string, seconds: number, reply: string | Error) => {
    const asked: number[] = [];
    const answer = async () => {
      asked.push(Date.now());
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      if (reply instanceof Error) throw reply;
      return reply;
    };
    return { asked, name, model: () => name, available: () => true, complete: answer, chat: async () => ({ text: await answer(), calls: [] }) };
  };
  /** Runs the work on the fake clock, and says how it ended and how many seconds it took. */
  const timed = async (work: () => Promise<unknown>) => {
    const began = Date.now();
    let done: { result: unknown; seconds: number } | null = null;
    void work().catch((e) => e).then((result) => { done = { result, seconds: (Date.now() - began) / 1000 }; });
    for (let i = 0; i < 240 && !done; i++) await vi.advanceTimersByTimeAsync(500);
    return done! as { result: unknown; seconds: number };
  };
  const jam = new Busy("503", 8_000);

  it.each([
    ["never answers", () => [slow("a", 999, good), slow("b", 999, good), slow("c", 999, good)]],
    ["answers badly and slowly", () => [slow("a", 13, "{}"), slow("b", 13, "{}"), slow("c", 13, "{}")]],
    ["is busy and slow to say so", () => [slow("a", 14, jam), slow("b", 14, jam), slow("c", 14, jam)]],
  ])("refuses within 45 seconds when every provider %s", async (_, providers) => {
    const { result, seconds } = await timed(() => generate(db, task, providers()));
    expect(result).toBeInstanceOf(AiUnavailable);
    expect(seconds).toBeLessThanOrEqual(45);
    expect(seconds).toBeGreaterThan(20);
  });

  it("still gets an answer from the last provider, and starts nothing with under 3 seconds left", async () => {
    const last = slow("c", 2, good);
    expect((await timed(() => generate(db, task, [slow("a", 999, good), slow("b", 999, good), last]))).result).toMatchObject({ recorded: false });
    const late = slow("c", 1, good);
    const began = Date.now();
    await timed(() => generate(db, { ...task, prompt: "other" }, [slow("a", 12, "{}"), slow("b", 12, "{}"), late]));
    for (const at of late.asked) expect(at - began).toBeLessThanOrEqual(35_000);
  });

  it("ends a chat turn within 30 seconds", async () => {
    const ask = () => converse(db, { system: "", messages: [], tools: [], about: ["x"] }, [slow("a", 7, jam), slow("b", 7, jam), slow("c", 7, jam)]);
    const { result, seconds } = await timed(ask);
    expect(result).toBeInstanceOf(AiUnavailable);
    expect(seconds).toBeLessThanOrEqual(30);
  });

  it("shares what is left of a request between all its calls", async () => {
    const end = Date.now() + 20_000;
    const write = (prompt: string) => generate(db, { ...task, prompt }, [slow(prompt, 999, good), slow(prompt, 999, good)]).catch((e) => e);
    const { seconds } = await timed(() => finishBy(end, async () => { await write("one"); await write("two"); }));
    expect(seconds).toBeLessThanOrEqual(20);
  });
});

describe("replies that arrive in pieces", () => {
  it("puts a space between two sentences, but never inside a word", () => {
    expect(joinParts(["Focus there.", "That campaign earned the most."])).toBe("Focus there. That campaign earned the most.");
    expect(joinParts(["Call An", "anya today", "."])).toBe("Call Ananya today.");
    expect(joinParts(["It cost ₹2.", "5 a print"])).toBe("It cost ₹2.5 a print");
  });
});
