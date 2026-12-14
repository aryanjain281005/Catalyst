import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { AiUnavailable, generate } from "@/lib/llm";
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

describe("generate", () => {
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

describe("replies that arrive in pieces", () => {
  it("puts a space between two sentences, but never inside a word", () => {
    expect(joinParts(["Focus there.", "That campaign earned the most."])).toBe("Focus there. That campaign earned the most.");
    expect(joinParts(["Call An", "anya today", "."])).toBe("Call Ananya today.");
    expect(joinParts(["It cost ₹2.", "5 a print"])).toBe("It cost ₹2.5 a print");
  });
});
