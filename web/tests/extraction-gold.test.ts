import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scoreChat, type GoldChat, type GoldFact } from "@/lib/chat-import/score";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import { otherHello } from "@/lib/data/generator";
import type { Fact } from "@/lib/data/types";
import { importChats, importOptions } from "@/lib/services/conversations";
import { aboutOf, goldLines, linesOf } from "@/lib/services/extraction";
import gold from "./fixtures/extraction-gold.json";

const chats = gold.chats as GoldChat[];
const requirement = (quantity: number): Fact => ({ type: "requirement", wants: "x", product: null, quantity, size: null, needed_words: null, needed_by: null });

describe("the labelled chats", () => {
  it("are forty, and every label points at a message by the right person", () => {
    expect(chats).toHaveLength(40);
    const side = { requirement: "in", price_quoted: "out", order_confirmed: "in", occasion: "in", lost_signal: "in", complaint: "in", open_question: "in", owner_answer: "out" } as Record<string, string>;
    for (const c of chats) for (const f of c.facts) for (const at of f.at) expect(side[f.type] ?? c.messages[at][0], `${c.id}: ${f.type}`).toBe(c.messages[at]?.[0]);
  });

  it.each(["2026-12-15T06:30:00Z", "2027-02-03T15:00:00Z"])("are word for word what the demo shows on %s, in one of its two greetings", async (day) => {
    const now = new Date(day);
    const store = demoBusinessStore(createDemoStore(now));
    const business = (await store.find())!;
    const db = store.db(business.id);
    const shown = async (title: string) => {
      const [talk] = await db.list("conversations", { eq: { title } });
      return aboutOf(linesOf(await db.list("messages", { eq: { conversation_id: talk.id } }), null));
    };
    for (const c of chats.filter((c) => c.id.startsWith("demo: "))) {
      const either = [c.messages, c.messages.map(([d, at, body]): GoldChat["messages"][number] => [d, at, otherHello(body) ?? body])].map((m) => aboutOf(goldLines(m)));
      expect(either, c.id).toContainEqual(await shown(c.id.slice(6)));
    }
    const files = ["WhatsApp Chat - Zoya Contractor.txt", "WhatsApp Chat with +91 00000 15365.txt", "WhatsApp Chat with Imran Cafe Chaukhat.txt"];
    const { results } = await importChats(db, business, files.map((name) => ({ name, bytes: readFileSync(`public/samples/${name}`) })), importOptions.parse({ action: "import" }), now);
    const samples = chats.filter((c) => c.id.startsWith("sample: "));
    for (const [i, r] of results.entries()) {
      if (!r.ok) throw new Error(r.message);
      const [talk] = await db.list("conversations", { eq: { lead_id: r.lead.id } });
      expect(aboutOf(linesOf(await db.list("messages", { eq: { conversation_id: talk.id } }), null)), r.file).toEqual(aboutOf(goldLines(samples[i].messages)));
    }
  });
});

describe("scoring", () => {
  const labels: GoldFact[] = [{ type: "requirement", at: [0, 2], expect: { quantity: 5 } }, { type: "delivered", at: [3], optional: true }, { type: "complaint", at: [3] }];
  it("counts right, wrong and missed, and details apart", () => {
    const { tally, details, mistakes } = scoreChat(labels, [{ fact: requirement(6), at: 2 }, { fact: requirement(5), at: 0 }, { fact: { type: "delivered" }, at: 3 }]);
    expect(tally.get("requirement")).toEqual({ right: 1, wrong: 1, missed: 0 });
    expect(tally.get("complaint")).toEqual({ right: 0, wrong: 0, missed: 1 });
    expect(tally.has("delivered")).toBe(false);
    expect(details).toEqual({ right: 0, total: 1 });
    expect(mistakes).toHaveLength(3);
  });
  it("pairs two facts in one message by their details", () => {
    const two: GoldFact[] = [{ type: "requirement", at: [0], expect: { quantity: 20 } }, { type: "requirement", at: [0], expect: { quantity: 2 } }];
    expect(scoreChat(two, [{ fact: requirement(2), at: 0 }, { fact: requirement(20), at: 0 }]).details).toEqual({ right: 2, total: 2 });
  });
});
