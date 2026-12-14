import { strToU8, zipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withoutContacts } from "@/lib/chat-import/contacts";
import { readChatFile, titleOf } from "@/lib/chat-import/files";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, Lead } from "@/lib/data/types";
import { importChats, importOptions, leadChats, listImports, pasteSchema, savePasted } from "@/lib/services/conversations";
import { runDue } from "@/lib/services/followups";
import { createLead, deleteLead, getLead, newLeadSchema } from "@/lib/services/leads";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
});

const chat = (...lines: string[]) => lines.join("\n");
const ASHA = chat(
  "20/11/26, 9:40 pm - Messages and calls are end-to-end encrypted.",
  "20/11/26, 9:41 pm - Asha Verma: Hi, need 40 A3 posters",
  "20/11/26, 9:41 pm - Asha Verma: call me on 98765 43210 or asha@mail.in",
  "20/11/26, 9:42 pm - IMPOSTER: Sure! ₹1,299. Pay to imposter@okaxis",
  "21/11/26, 10:00 am - Asha Verma: ok",
  "21/11/26, 10:00 am - Asha Verma: ok",
);
const file = (name: string, text: string) => ({ name, bytes: strToU8(text) });
const run = (files: { name: string; bytes: Uint8Array }[], options: object = {}, at = now) => importChats(db, business, files, importOptions.parse({ action: "import", ...options }), at);
const preview = async (files: { name: string; bytes: Uint8Array }[], options: object = {}) => (await importChats(db, business, files, importOptions.parse({ action: "preview", ...options }), now)).files;
const count = async () => Object.fromEntries(await Promise.all((["leads", "conversations", "messages", "chat_imports", "lead_activities"] as const).map(async (t) => [t, (await db.list(t)).length])));
const asha = async () => (await db.list("leads", { eq: { name: "Asha Verma" } }))[0] as Lead;

describe("importing a chat", () => {
  it("shows what would happen and changes nothing", async () => {
    const before = await count();
    expect(await preview([file("WhatsApp Chat with Asha Verma.txt", ASHA)])).toEqual([{
      ok: true, file: "WhatsApp Chat with Asha Verma.txt", title: "Asha Verma", messages: 5, media: 0, from: "2026-11-20T16:10:00.000Z", to: "2026-11-21T04:30:00.000Z", lead: null, notes: [],
    }]);
    expect(await count()).toEqual(before);
  });

  it("adds the lead, the conversation and one reply a day", async () => {
    const { results } = await run([file("WhatsApp Chat with Asha Verma.txt", ASHA)]);
    expect(results).toMatchObject([{ ok: true, added: 6, new_lead: true, stopped: 0, lead: { name: "Asha Verma" } }]);
    const lead = await asha();
    expect(lead).toMatchObject({ source: "whatsapp", origin: "import", status: "contacted", created_at: "2026-11-20T16:10:00.000Z", last_contacted_at: "2026-11-20T16:12:00.000Z" });
    const log = await db.list("lead_activities", { eq: { lead_id: lead.id }, order: { by: "occurred_at" } });
    // The first message is the enquiry, not a reply.
    expect(log.map((a) => a.type).filter((t) => t !== "scored")).toEqual(["created", "reply_received"]);
    const [talk] = await leadChats(db, lead.id);
    expect(talk.messages.map((m) => [m.direction, m.body])).toEqual([
      ["system", "Messages and calls are end-to-end encrypted."], ["in", "Hi, need 40 A3 posters"], ["in", "call me on [phone number] or [email]"],
      ["out", "Sure! ₹1,299. Pay to [UPI ID]"], ["in", "ok"], ["in", "ok"],
    ]);
  });

  it("adds nothing the second time, and only what is new from a longer export", async () => {
    await run([file("WhatsApp Chat with Asha Verma.txt", ASHA)]);
    const before = await count();
    expect((await run([file("WhatsApp Chat with Asha Verma (1).txt", ASHA)])).results).toMatchObject([{ added: 0, new_lead: false }]);
    expect(await count()).toEqual(before);
    const longer = `${ASHA}\n21/11/26, 10:00 am - Asha Verma: ok\n22/11/26, 9:00 am - Asha Verma: Any update?`;
    expect((await run([file("WhatsApp Chat with Asha Verma.txt", longer)])).results).toMatchObject([{ added: 2, new_lead: false }]);
    expect(await count()).toMatchObject({ leads: before.leads, conversations: before.conversations, messages: before.messages + 2, chat_imports: before.chat_imports + 1 });
  });

  it("finds the lead by phone number, then by exact name, and asks nobody twice", async () => {
    const { lead } = await createLead(db, newLeadSchema.parse({ name: "A. Verma", phone: "098765-43210" }));
    const byPhone = ASHA.replaceAll("Asha Verma:", "+91 98765 43210:");
    expect(await preview([file("WhatsApp Chat with +91 98765 43210.txt", byPhone)])).toMatchObject([{ lead: { id: lead.id } }]);
    await run([file("WhatsApp Chat with +91 98765 43210.txt", byPhone)]);
    const [talk] = await db.list("conversations", { eq: { lead_id: lead.id } });
    expect((await db.list("messages", { eq: { conversation_id: talk.id, direction: "in" } })).map((m) => m.sender_label)).toEqual(["", "", "", ""]);
    expect((await db.get("leads", lead.id))?.status).toBe("contacted");
    const other = (await createLead(db, newLeadSchema.parse({ name: "Asha Verma", email: "x@y.in" }))).lead;
    expect(await preview([file("WhatsApp Chat with Asha Verma.txt", ASHA)])).toMatchObject([{ lead: { id: other.id } }]);
    await createLead(db, newLeadSchema.parse({ name: "Asha Verma", email: "z@y.in" }));
    expect(await preview([file("WhatsApp Chat with Asha Verma.txt", ASHA)])).toMatchObject([{ lead: null, notes: [expect.stringContaining("2 leads are called")] }]);
  });

  it("asks which name is the owner's, once", async () => {
    const own = ASHA.replaceAll("IMPOSTER:", "Nik:");
    const [asked] = await preview([file("chat.txt", own)]);
    expect(asked).toMatchObject({ ok: false, names: ["Asha Verma", "Nik"] });
    await run([file("chat.txt", own)], { owner: "Nik" });
    expect(await preview([file("other.txt", "20/11/26, 9:41 pm - Ravi: hi\n20/11/26, 9:42 pm - Nik: hello")])).toMatchObject([{ ok: true, title: "Ravi" }]);
  });
  it("sees the owner as the one who is in every chat", async () =>
    expect(await preview([file("a.txt", "20/11/26, 9:41 pm - Ravi: hi\n20/11/26, 9:42 pm - Nik: hello"), file("b.txt", "20/11/26, 9:41 pm - Mina: hi\n20/11/26, 9:42 pm - Nik: hello")]))
      .toMatchObject([{ title: "Ravi" }, { title: "Mina" }]));

  it("refuses groups and unclear dates, and imports the files that are fine", async () => {
    const group = "20/11/26, 9:41 pm - A: hi\n20/11/26, 9:42 pm - B: hello\n20/11/26, 9:43 pm - C: hey";
    const unclear = "03/04/26, 9:41 pm - Ravi: hi\n03/04/26, 9:42 pm - IMPOSTER: hello";
    const { files, results } = await run([file("g.txt", group), file("d.txt", unclear), file("WhatsApp Chat with Asha Verma.txt", ASHA), file("e.txt", "")]);
    expect(files).toMatchObject([{ file: "g.txt", message: expect.stringContaining("group chat") }, { file: "d.txt", dates: { dmy: "3 April 2026" } }, { file: "e.txt", message: "This file is empty." }]);
    expect(results).toMatchObject([{ ok: true, added: 6 }]);
    expect((await run([file("d.txt", unclear)], { orders: { "d.txt": "mdy" } })).results).toMatchObject([{ ok: true, added: 2 }]);
  });

  it("keeps the original text only when the owner asked for it", async () => {
    business.keep_chat_text = true;
    await run([file("WhatsApp Chat with Asha Verma.txt", ASHA)]);
    const row = (await db.list("messages")).find((m) => m.original)!;
    expect(row).toMatchObject({ body: "call me on [phone number] or [email]", original: "call me on 98765 43210 or asha@mail.in" });
  });

  it("can be taken out again, with the lead it added unless someone worked on it", async () => {
    const before = await count();
    await run([file("WhatsApp Chat with Asha Verma.txt", ASHA)]);
    const [first] = await listImports(db);
    expect(await db.removeChatImport(first.id)).toEqual({ messages: 6, leads: 1 });
    expect(await count()).toEqual(before);
    expect(await db.removeChatImport(first.id)).toBeNull();
    await run([file("WhatsApp Chat with Asha Verma.txt", ASHA)]);
    await db.insert("lead_activities", [{ lead_id: (await asha()).id, type: "note", body: "Called" }]);
    expect(await db.removeChatImport((await listImports(db))[0].id)).toEqual({ messages: 6, leads: 0 });
    expect(await asha()).toMatchObject({ chat_import_id: null });
    expect((await getLead(db, (await asha()).id, now))?.activities.map((a) => a.type)).toEqual(["note"]);
  });

  it("goes when its lead is deleted", async () => {
    const before = await count();
    await run([file("WhatsApp Chat with Asha Verma.txt", ASHA)]);
    await deleteLead(db, (await asha()).id);
    expect(await count()).toMatchObject({ messages: before.messages, conversations: before.conversations });
  });
});

describe("a reply in a chat", () => {
  const drafted = "2026-11-20T18:00:00.000Z";
  async function running(status: "active" | "draft" = "active") {
    const { lead } = await createLead(db, newLeadSchema.parse({ name: "Asha Verma", phone: "98111 22233", email: "asha@mail.in" }));
    const [sequence] = await db.insert("sequences", [{ lead_id: lead.id, goal: "Order", status, created_at: drafted }]);
    const messages = await db.insert("followup_messages", [
      { sequence_id: sequence.id, lead_id: lead.id, step: 1, channel: "whatsapp", body: "Hi", status: status === "draft" ? "draft" : "sent", scheduled_at: "2026-11-20T18:30:00.000Z", created_at: drafted },
      { sequence_id: sequence.id, lead_id: lead.id, step: 2, channel: "email", subject: "Posters", body: "Still keen?", status: status === "draft" ? "draft" : "scheduled", scheduled_at: "2026-12-10T05:00:00.000Z", created_at: drafted },
    ]);
    const state = async () => [(await db.get("sequences", sequence.id))?.status, ...(await Promise.all(messages.map((m) => db.get("followup_messages", m.id)))).map((m) => m?.status)];
    return { lead, state };
  }

  it("stops the follow-ups that are waiting, and counts the sent one as answered", async () => {
    const { lead, state } = await running();
    const { results } = await run([file("WhatsApp Chat with Asha Verma.txt", ASHA)]);
    expect(results).toMatchObject([{ lead: { id: lead.id }, stopped: 1 }]);
    expect(await state()).toEqual(["completed", "replied", "cancelled"]);
    expect((await getLead(db, lead.id, now))?.engaged.score).toBeGreaterThan(0);
  });
  it("stops drafts that no longer fit", async () => {
    const { state } = await running("draft");
    await run([file("WhatsApp Chat with Asha Verma.txt", ASHA)]);
    expect(await state()).toEqual(["cancelled", "cancelled", "cancelled"]);
  });
  it("leaves follow-ups alone when the customer last wrote before they were drafted", async () => {
    const { state } = await running();
    expect((await run([file("WhatsApp Chat with Asha Verma.txt", ASHA.split("\n").slice(0, 4).join("\n"))])).results).toMatchObject([{ stopped: 0 }]);
    expect(await state()).toEqual(["active", "sent", "scheduled"]);
  });
  it("is checked again before anything goes out", async () => {
    const { lead, state } = await running();
    await db.insert("conversations", [{ lead_id: lead.id, channel: "whatsapp", title: "Asha Verma", last_in_at: "2026-12-01T00:00:00.000Z" }]);
    await runDue(db, business, now);
    expect((await state())[2]).toBe("cancelled");
  });
});

describe("pasted chats", () => {
  const paste = (id: string, text: string, more: object = {}) => savePasted(db, business, id, pasteSchema.parse({ text, ...more }), now);
  const add = async () => (await createLead(db, newLeadSchema.parse({ name: "Asha Verma", phone: "98111 22233" }))).lead;

  it("become the lead's conversation, once", async () => {
    const lead = await add();
    const text = "Asha: need 40 posters\nAsha: by Friday\nMe: ok, ₹1,299\nAsha: done";
    expect(await paste(lead.id, text, { customer: "Asha" })).toEqual({ added: 4, stopped: 0 });
    expect(await paste(lead.id, text, { customer: "Asha" })).toEqual({ added: 0, stopped: 0 });
    const [talk] = await leadChats(db, lead.id);
    expect(talk.messages.map((m) => [m.direction, m.body, m.time_known])).toEqual([["in", "need 40 posters", false], ["in", "by Friday", false], ["out", "ok, ₹1,299", false], ["in", "done", false]]);
  });
  it("make way for the same words from the real export, and don't come back", async () => {
    const lead = await add();
    const text = "Asha Verma: Hi, need 40 A3 posters\nAsha Verma: only here";
    await paste(lead.id, text);
    await run([file("WhatsApp Chat with Asha Verma.txt", ASHA)]);
    const bodies = async () => (await leadChats(db, lead.id))[0].messages.filter((m) => m.body.startsWith("Hi") || m.body === "only here").map((m) => [m.body, m.time_known]);
    expect(await bodies()).toEqual([["Hi, need 40 A3 posters", true], ["only here", false]]);
    expect(await paste(lead.id, text)).toMatchObject({ added: 0 });
    expect(await bodies()).toHaveLength(2);
  });
  it("read WhatsApp's copied times, and tell the shop from the customer", async () => {
    const lead = await add();
    await paste(lead.id, "[13/11, 9:41 pm] Riya ✨: Hi\n[13/11, 9:42 pm] IMPOSTER: Hello");
    expect((await leadChats(db, lead.id))[0].messages.map((m) => [m.direction, m.sent_at])).toEqual([["in", "2026-11-13T16:11:00.000Z"], ["out", "2026-11-13T16:12:00.000Z"]]);
  });
  it("need a lead, and only one customer", async () => {
    expect(await paste("00000000-0000-4000-8000-0000000000ff", "hello there")).toBeNull();
    await expect(paste((await add()).id, "A: x\nA: x\nB: y\nB: y\nC: z\nC: z")).rejects.toThrow(/3 people/);
  });
});

describe("chat files", () => {
  const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
  it("know the contact from the file name", () => {
    expect(["WhatsApp Chat with Riya.txt", "WhatsApp Chat - Riya (2).zip", "a/WhatsApp Chat with +91 98765 43210.txt", "_chat.txt"].map(titleOf)).toEqual(["Riya", "Riya", "+91 98765 43210", null]);
  });
  it("are read from a zip, and say when photos were left out", () => {
    expect(readChatFile("WhatsApp Chat - Riya.zip", zip({ "_chat.txt": "hello", "00001-PHOTO.jpg": "x", "notes.txt": "from the customer" })))
      .toEqual([{ file: "WhatsApp Chat - Riya.zip", title: "Riya", text: "hello", notes: ["2 photos and other files were left out. Only the text is imported."] }]);
    expect(readChatFile("all.zip", zip({ "WhatsApp Chat with A.txt": "1", "WhatsApp Chat with B.txt": "2" }))).toMatchObject([{ title: "A" }, { title: "B" }]);
  });
  it.each([
    ["only photos", "x.zip", zip({ "a.jpg": "x" }), /only photos/],
    ["an empty zip", "x.zip", zip({}), /can't be opened|no chat/],
    ["a broken zip", "x.zip", new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9]), /can't be opened/],
    ["another kind of file", "x.pdf", strToU8("hello"), /\.txt or \.zip/],
    ["a picture named .txt", "x.txt", new Uint8Array([0x89, 0, 1]), /isn't a text file/],
  ])("explain the problem with %s", (_, name, bytes, message) => expect((readChatFile(name, bytes) as { message: string }).message).toMatch(message));
  it("can't be used to fill the memory", () => {
    const bomb = zipSync({ "a.txt": new Uint8Array(21 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(100_000);
    expect(readChatFile("x.zip", bomb)).toMatchObject({ message: expect.stringContaining("too large") });
    expect(readChatFile("x.zip", zip(Object.fromEntries(Array.from({ length: 5_001 }, (_, i) => [`${i}.jpg`, ""]))))).toMatchObject({ message: expect.stringContaining("too many files") });
  });
});

it("hides contact details and leaves prices, sizes and dates alone", () => {
  expect(withoutContacts("98765 43210, +91-98765-43210, a.b@c.co.in, shop@okicici")).toBe("[phone number], [phone number], [email], [UPI ID]");
  const text = "40 x A3 @ ₹1,299 each by 20/12/2026, order 123456, see @imposter.in";
  expect(withoutContacts(text)).toBe(text);
});
