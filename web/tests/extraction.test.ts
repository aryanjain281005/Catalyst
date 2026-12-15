import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, Extraction, Lead } from "@/lib/data/types";
import type { Provider } from "@/lib/llm/providers";
import { importChats, importOptions } from "@/lib/services/conversations";
import { decide, decisionSchema, factText, leadSuggestions, readDue, readLead, READS_PER_DAY } from "@/lib/services/extraction";
import { typeOf } from "@/lib/services/trust";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
beforeEach(async () => {
  vi.useFakeTimers({ now, toFake: ["Date"] });
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const store = demoBusinessStore(createDemoStore(now));
  business = { ...(await store.find())!, is_demo: false };
  db = store.db(business.id);
  for (const c of await db.list("conversations")) await db.update("conversations", c.id, { unread_since: null });
  return () => { vi.useRealTimers(); };
});

const CHAT = [
  "24/11/26, 9:41 am - Asha Verma: Hi, need 40 A3 posters by Friday", // m1
  "24/11/26, 9:50 am - IMPOSTER: Sure! 40 prints is ₹4,500. Delivery takes 3 to 4 days", // m2
  "24/11/26, 9:55 am - Asha Verma: ok done, confirm. It's for my sister's wedding on 14 January", // m3
  "24/11/26, 10:05 am - Asha Verma: Paid 2250 just now", // m4
  "24/11/26, 10:06 am - Asha Verma: do you deliver to Vellore?", // m5
];
const fact = (type: string, message: string, quote: string, more: object = {}) => ({ type, message, quote, ...more });
const want = (more: object = {}) => fact("requirement", "m1", "need 40 A3 posters by Friday", { product: "Custom A3 poster", quantity: 40, size: "A3", when: "by Friday", detail: "A3 posters", ...more });
const ai = (...replies: object[][]) => {
  const complete = vi.fn(async () => {
    const next = replies.length > 1 ? replies.shift()! : replies[0];
    if (!next) throw new Error("busy");
    return JSON.stringify({ facts: next });
  });
  return { name: "fake", model: () => "fake-1", available: () => true, complete } satisfies Provider;
};
async function add(lines = CHAT) {
  await importChats(db, business, [{ name: "WhatsApp Chat with Asha Verma.txt", bytes: new TextEncoder().encode(lines.join("\n")) }], importOptions.parse({ action: "import" }), now);
  return (await db.list("leads", { eq: { name: "Asha Verma" } }))[0] as Lead;
}
const found = async (lead: Lead) => db.list("extractions", { eq: { lead_id: lead.id } });
const read = (lead: Lead, provider: Provider, at = now) => readLead(db, business, lead.id, at, [provider]);

describe("reading a chat", () => {
  it("saves each fact with its words, its message and a date worked out by code", async () => {
    const lead = await add();
    const provider = ai([want(), fact("price_quoted", "m2", "40 prints is ₹4,500", { amount: 4500, detail: "40 prints" }), fact("order_confirmed", "m3", "ok done, confirm"),
      fact("occasion", "m3", "my sister's wedding on 14 January", { detail: "sister's wedding", when: "14 January" }), fact("advance_paid", "m4", "Paid 2250", { amount: 2250 }),
      fact("open_question", "m5", "do you deliver to Vellore?", { detail: "Do you deliver to Vellore?" }), fact("owner_answer", "m2", "Delivery takes 3 to 4 days", { topic: "delivery", question: "How long does delivery take?", detail: "Delivery takes 3 to 4 days" })]);
    expect(await read(lead, provider)).toEqual({ read: 1, found: 7 });
    const rows = await found(lead);
    expect(rows.map((r) => factText(r.fact))).toEqual([
      "Wants 40 × Custom A3 poster by 27 Nov", "You quoted ₹4,500 for 40 prints", "Confirmed the order", "Sister's wedding on 14 Jan", "Paid ₹2,250 in advance", "Waiting for an answer: Do you deliver to Vellore?", "You tell customers: Delivery takes 3 to 4 days",
    ]);
    expect(rows.map((r) => r.status)).toEqual(["proposed", "proposed", "proposed", "proposed", "proposed", "auto", "proposed"]);
    const message = await db.get("messages", rows[0].message_id!);
    expect(message?.body).toContain(rows[0].quote);
    // Nothing on the lead changes until a person says so.
    expect(await db.get("leads", lead.id)).toMatchObject({ status: "contacted", est_value: 0, interest: "" });
    const { proposed, questions, unread } = await leadSuggestions(db, business, lead.id);
    expect([proposed.length, questions.length, unread]).toEqual([6, 1, 0]);
  });

  it("never sends contact details to the AI", async () => {
    const lead = await add([...CHAT, "24/11/26, 10:07 am - Asha Verma: call 98765 43210, mail asha@mail.in, pay asha@okaxis"]);
    business.keep_chat_text = true;
    const provider = ai([]);
    await read(lead, provider);
    const sent = JSON.stringify(provider.complete.mock.calls);
    expect(sent).toContain("[phone number]");
    expect(sent).not.toMatch(/43210|asha@|Asha/);
  });

  it.each([
    ["an invented quote", want({ quote: "need 50 A3 posters by Friday", quantity: 50 }), /is not in that message/],
    ["an amount that isn't in the quote", fact("price_quoted", "m2", "40 prints is ₹4,500", { amount: 4000 }), /amount 4000 is not in/],
    ["a number that counts something else as an amount", fact("price_quoted", "m2", "Delivery takes 3 to 4 days", { amount: 4 }), /amount 4 is not in/],
    ["a quantity from nowhere", want({ quantity: 100 }), /quantity 100 is not in/],
    ["a past date", fact("requirement", "m1", "need 40 A3 posters by 20 November 2026", { detail: "posters", when: "20 November 2026" }), /is before the message/],
    ["a date the customer didn't write", want({ when: "by Monday" }), /"by Monday" is not in that message/],
    ["the shop's words as the customer's", fact("order_confirmed", "m2", "Sure!"), /written by the shop/],
    ["the customer's words as the shop's", fact("price_quoted", "m4", "Paid 2250", { amount: 2250 }), /written by the customer/],
    ["a product we don't sell", want({ product: "Canvas print" }), /not on the product list/],
    ["a message that isn't there", want({ message: "m9" }), /no message m9/],
    ["an invented number in the summary", fact("owner_answer", "m2", "Delivery takes 3 to 4 days", { topic: "delivery", question: "How long does delivery take?", detail: "Delivery takes 2 days" }), /number 2 \(day\) in the detail/],
  ])("refuses %s, says why, and keeps the rest", async (_, bad, reason) => {
    const lead = await add(bad.quote.includes("20 November") ? ["24/11/26, 9:41 am - Asha Verma: need 40 A3 posters by 20 November 2026", ...CHAT.slice(1)] : CHAT);
    const good = fact("advance_paid", "m4", "Paid 2250", { amount: 2250 });
    const provider = ai([bad, good], [bad, good]);
    await read(lead, provider);
    expect(provider.complete).toHaveBeenCalledTimes(2);
    expect((await found(lead)).map((r) => r.type)).toEqual(["advance_paid"]);
    const [log] = await db.list("ai_generations", { eq: { kind: "chat_facts" } });
    expect(log).toMatchObject({ ok: true, caught: 2 });
    for (const r of log.rejections) expect(r.reason).toMatch(reason);
    expect(typeOf(log.rejections[0].reason)).toBe("Details that don't exist");
  });

  it("lets the AI correct itself first", async () => {
    const lead = await add();
    await read(lead, ai([want({ quantity: 100 })], [want()]));
    expect((await found(lead))[0].fact).toMatchObject({ quantity: 40 });
  });

  it("drops a question that the shop has answered since", async () => {
    const lead = await add([...CHAT, "24/11/26, 11:00 am - IMPOSTER: Yes we do"]);
    await read(lead, ai([fact("open_question", "m5", "do you deliver to Vellore?", { detail: "Delivery to Vellore?" })]));
    expect(await found(lead)).toEqual([]);
  });

  it("reads only what is new the next time, and never suggests the same thing twice", async () => {
    const lead = await add();
    await read(lead, ai([want()]));
    expect(await read(lead, ai([want()]))).toEqual({ read: 0, found: 0 });
    vi.setSystemTime(now.getTime() + 1000);
    await add([...CHAT, "25/11/26, 9:00 am - Asha Verma: make it 50 A3 posters by Friday"]);
    const old = ai([want()]);
    await read(lead, old);
    expect(JSON.stringify(old.complete.mock.calls[0])).toMatch(/Earlier messages, already read.*m1.*New messages:.*m6/);
    expect(await found(lead)).toHaveLength(1);
    vi.setSystemTime(now.getTime() + 2000);
    await db.removeChatImport((await db.list("chat_imports", { order: { by: "created_at" } }))[0].id);
    expect(await db.list("messages", { eq: { conversation_id: (await db.list("conversations", { eq: { lead_id: lead.id } }))[0].id } })).toHaveLength(1);
    expect(await found(lead)).toEqual([]);
  });

  it("waits and tries again later when the AI is busy", async () => {
    const lead = await add();
    await expect(read(lead, ai())).rejects.toThrow(/couldn't write/);
    const [talk] = await db.list("conversations", { eq: { lead_id: lead.id } });
    expect(talk.unread_since).toBe("2026-12-14T06:45:00.000Z");
    expect(await readDue(db, business, new Date(now.getTime() + 5 * 60_000), [ai([want()])])).toBe(0);
    expect(await readDue(db, business, new Date(now.getTime() + 17 * 60_000), [ai([want()])])).toBe(1);
    expect(await found(lead)).toHaveLength(1);
  });

  it("stops reading in the background after its share of the day's AI limit", async () => {
    const lead = await add();
    const at = new Date(now.getTime() + 5 * 60_000);
    const [sample] = await db.list("ai_generations", { limit: 1 });
    const used = Array.from({ length: READS_PER_DAY }, () => ({ ...sample, id: crypto.randomUUID(), kind: "chat_facts", provider: "gemini", created_at: now.toISOString() }));
    await db.insert("ai_generations", used);
    expect(await readDue(db, business, at, [ai([want()])])).toBe(0);
    // The owner can still ask for it.
    expect(await read(lead, ai([want()]), at)).toEqual({ read: 1, found: 1 });
  });

  it("never spends live AI in the background on the sample business, but its owner can still ask", async () => {
    business = { ...business, is_demo: true };
    const lead = await add();
    const at = new Date(now.getTime() + 5 * 60_000);
    const background = ai([want()]);
    expect(await readDue(db, business, at, [background])).toBe(0);
    expect(background.complete).not.toHaveBeenCalled();
    expect((await db.list("conversations", { eq: { lead_id: lead.id } }))[0].unread_since).not.toBeNull();
    expect(await read(lead, ai([want()]), at)).toEqual({ read: 1, found: 1 });
  });

  it("drops its answer when new messages came while it was reading", async () => {
    const lead = await add();
    const [talk] = await db.list("conversations", { eq: { lead_id: lead.id } });
    const slow = ai([want()]);
    slow.complete.mockImplementationOnce(async () => { await db.update("conversations", talk.id, { unread_since: "2026-12-14T06:31:00.000Z" }); return JSON.stringify({ facts: [want()] }); });
    expect(await read(lead, slow)).toEqual({ read: 1, found: 0 });
    expect(await db.get("conversations", talk.id)).toMatchObject({ unread_since: "2026-12-14T06:31:00.000Z", read_until: null });
  });

  it("leaves old chats alone", async () => {
    const lead = await add(["05/03/25, 9:41 am - Asha Verma: need 40 A3 posters", "25/03/25, 9:42 am - IMPOSTER: ok"]);
    expect((await db.list("conversations", { eq: { lead_id: lead.id } }))[0].unread_since).toBeNull();
  });
});

describe("deciding", () => {
  const suggest = async (...facts: object[]) => {
    const lead = await add();
    await read(lead, ai(facts));
    return { lead, rows: await found(lead) };
  };
  const act = (e: Extraction, action: "accept" | "reject", fact?: object) => decide(db, business, e.id, decisionSchema.parse({ action, ...(fact && { fact }) }), now);

  it("accepting a requirement fills in the lead and notes the evidence", async () => {
    const { lead, rows } = await suggest(want());
    expect(await act(rows[0], "accept")).toMatchObject({ status: "accepted", decided_at: now.toISOString() });
    expect(await db.get("leads", lead.id)).toMatchObject({ interest: "Custom A3 poster", est_value: 40 * 299 });
    const notes = await db.list("lead_activities", { eq: { lead_id: lead.id, type: "note" } });
    expect(notes[0].body).toBe('Wants 40 × Custom A3 poster by 27 Nov. From the chat: "need 40 A3 posters by Friday"');
    await expect(act(rows[0], "reject")).rejects.toThrow(/already decided/);
  });
  it("an edit counts as the owner's own words", async () => {
    const { lead, rows } = await suggest(want());
    const { wants, product, size } = rows[0].fact as Extract<Extraction["fact"], { type: "requirement" }>;
    expect(await act(rows[0], "accept", { type: "requirement", wants, product, size, quantity: 50, needed_by: "2026-12-18" })).toMatchObject({ status: "edited", fact: { quantity: 50, needed_by: "2026-12-18" } });
    expect(await db.get("leads", lead.id)).toMatchObject({ est_value: 50 * 299 });
    await expect(act(rows[0], "accept", { type: "lost_signal", reason: "price" })).rejects.toThrow(/doesn't fit/);
  });
  it("a price, a yes and a no move the lead, at the time they were written", async () => {
    const { lead, rows } = await suggest(fact("price_quoted", "m2", "40 prints is ₹4,500", { amount: 4500 }), fact("order_confirmed", "m3", "ok done, confirm"));
    await act(rows[0], "accept");
    expect(await db.get("leads", lead.id)).toMatchObject({ est_value: 4500, status: "proposal" });
    await act(rows[1], "accept");
    expect(await db.get("leads", lead.id)).toMatchObject({ status: "won", converted_at: "2026-11-24T04:25:00.000Z" });
  });
  it("a lost reason is kept, and cleared when the lead comes back", async () => {
    const { lead, rows } = await suggest(fact("lost_signal", "m1", "need 40 A3 posters", { reason: "price" }));
    await act(rows[0], "accept");
    expect(await db.get("leads", lead.id)).toMatchObject({ status: "lost", lost_reason: "price" });
    const { moveLead } = await import("@/lib/services/leads");
    expect(await moveLead(db, lead.id, "contacted", now)).toMatchObject({ lost_reason: null });
  });
  it("an answer from the chat is saved for everyone, and isn't suggested again", async () => {
    for (const f of await db.list("business_facts")) await db.remove("business_facts", f.id);
    const told = fact("owner_answer", "m2", "Delivery takes 3 to 4 days", { topic: "delivery", question: "How long does delivery take?", detail: "Delivery takes 3 to 4 days" });
    const { lead, rows } = await suggest(told);
    await act(rows[0], "accept");
    expect(await db.list("business_facts")).toMatchObject([{ answer: "Delivery takes 3 to 4 days", topic: "delivery", source: "chat", evidence_message_id: rows[0].message_id, status: "active" }]);
    expect(await db.list("lead_activities", { eq: { lead_id: lead.id, type: "note" } })).toEqual([]);
    vi.setSystemTime(now.getTime() + 1000);
    await add([...CHAT, "25/11/26, 9:00 am - Asha Verma: how long for delivery again?", "25/11/26, 9:05 am - IMPOSTER: Delivery takes 3 to 4 days"]);
    expect(await read(lead, ai([{ ...told, message: "m7" }]))).toEqual({ read: 1, found: 0 });
  });
  it("rejecting changes nothing on the lead", async () => {
    const { lead, rows } = await suggest(want());
    const before = [await db.get("leads", lead.id), await db.list("lead_activities")];
    await act(rows[0], "reject");
    expect([await db.get("leads", lead.id), await db.list("lead_activities")]).toEqual(before);
  });
});
