import { proseProblem } from "@/lib/llm/prose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, Lead } from "@/lib/data/types";
import type { Provider } from "@/lib/llm/providers";
import { allowedPrices, approveSequence, changeMessage, checkDraft, draftFollowups, followupBoard, planTimes, runDue, stopSequence } from "@/lib/services/followups";
import { getLead, listLeads } from "@/lib/services/leads";
import { fromIndiaInput, toIndiaInput } from "@/lib/time";

const now = new Date("2026-12-14T06:30:00Z"); // noon in India
const later = (days: number) => new Date(now.getTime() + days * 86_400_000);
const message = { channel: "whatsapp" as const, days_from_now: 1, time_of_day: "evening" as const, subject: "", body: "Hi, still keen on the poster?" };
const says = (...messages: object[]): Provider => ({ name: "fake", model: () => "fake", available: () => true, complete: async () => JSON.stringify({ messages }) });

let db: Db;
let business: Business;
let lead: Lead;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  lead = (await followupBoard(db, business, now)).quiet.find((l) => l.phone)!;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
const draft = (messages: object[] = [message, { ...message, days_from_now: 4 }]) =>
  draftFollowups(db, business, { lead_id: lead.id, goal: "Get a reply", channels: ["whatsapp"], count: messages.length }, now, [says(...messages)]);
const messagesOf = (id: string) => db.list("followup_messages", { eq: { sequence_id: id }, order: { by: "step" } });

describe("checkDraft", () => {
  const rules = { channels: ["whatsapp" as const, "email" as const], count: 1, prices: [299, 4999], samples: "Your wall called. It's bored." };
  it.each([
    ["a known price", { body: "The A3 is ₹299." }, null],
    ["a known price with a comma", { body: "Fifty prints are Rs. 4,999." }, null],
    ["an invented price", { body: "Yours for ₹249!" }, /₹249/],
    ["an invented discount", { body: "Get 10% off." }, /discount/],
    ["an unfilled blank", { body: "Hi [Name]" }, /placeholder/],
    ["a copied sample line", { body: "Hi! Your wall called, again." }, /sample line/],
    ["talk of tracking", { body: "We saw you looking at posters." }, /watching/],
    ["a link", { body: "See www.example.com" }, /link/],
    ["a channel nobody chose", { channel: "linkedin" as const }, /Only use/],
    ["an email with no subject", { channel: "email" as const }, /subject/],
    ["a long WhatsApp message", { body: "a".repeat(400) }, /under 350/],
  ])("handles %s", (_, change, expected) => {
    const result = checkDraft([{ ...message, ...change }], rules);
    if (expected) expect(result).toMatch(expected);
    else expect(result).toBeNull();
  });
  it("wants the number of messages that was asked for", () => expect(checkDraft([], rules)).toMatch(/exactly 1/));
});

describe("planning times", () => {
  it("keeps messages in the future and at least a day apart", () => {
    const plan = (...steps: [number, "morning" | "evening"][]) => planTimes(steps.map(([days_from_now, time_of_day]) => ({ days_from_now, time_of_day })), now).map(toIndiaInput);
    expect(plan([0, "evening"], [0, "evening"])).toEqual(["2026-12-14T18:00", "2026-12-15T18:00"]);
    expect(plan([0, "morning"])).toEqual(["2026-12-15T10:00"]);
  });
  it("reads form times as Indian time", () => expect(fromIndiaInput("2026-12-14T18:00")).toBe("2026-12-14T12:30:00.000Z"));
});

describe("follow-up sequences", () => {
  it("are saved as drafts, and nothing is sent before approval", async () => {
    const sequence = (await draft())!;
    expect((await messagesOf(sequence.id)).map((m) => [m.status, m.created_by])).toEqual([["draft", "ai"], ["draft", "ai"]]);
    await runDue(db, business, later(30));
    expect((await messagesOf(sequence.id)).every((m) => m.status === "draft")).toBe(true);
    await expect(changeMessage(db, business, (await messagesOf(sequence.id))[0].id, { action: "send", via: "demo" }, now)).rejects.toThrow(/Approve/);
  });

  it("replace an older draft, but never one that is running", async () => {
    const first = (await draft())!;
    const second = (await draft())!;
    expect(await db.get("sequences", first.id)).toBeNull();
    expect(await messagesOf(first.id)).toHaveLength(0);
    await approveSequence(db, second.id, now);
    await expect(draft()).rejects.toThrow(/already has/);
  });

  it("go out when due, show on the timeline, and finish", async () => {
    const { id } = (await draft())!;
    await approveSequence(db, id, now);
    await runDue(db, business, later(2));
    expect((await messagesOf(id)).map((m) => m.status)).toEqual(["due", "scheduled"]);
    expect((await followupBoard(db, business, later(2))).ready.map((s) => s.id)).toContain(id);
    const [first, second] = await messagesOf(id);
    await changeMessage(db, business, first.id, { action: "send", via: "whatsapp_link" }, later(2));
    const detail = (await getLead(db, lead.id, later(2)))!;
    expect(detail.activities.some((a) => a.type === "message_sent" && a.body.includes(message.body))).toBe(true);
    expect(detail.lead.last_contacted_at).toBe(later(2).toISOString());
    await runDue(db, business, later(9));
    await changeMessage(db, business, second.id, { action: "send", via: "demo" }, later(9));
    expect((await db.get("sequences", id))!.status).toBe("completed");
  });

  it("move forward when approved late", async () => {
    const { id } = (await draft())!;
    await approveSequence(db, id, later(5));
    const times = (await messagesOf(id)).map((m) => Date.parse(m.scheduled_at!));
    expect(times[0]).toBeGreaterThan(later(5).getTime());
    expect(times[0]).toBeLessThan(later(6).getTime() + 1);
    expect(times[1] - times[0]).toBe(3 * 86_400_000);
  });

  it("stop after a reply, which raises engagement", async () => {
    const { id } = (await draft())!;
    await approveSequence(db, id, now);
    const [first] = await messagesOf(id);
    await changeMessage(db, business, first.id, { action: "send", via: "demo" }, now);
    const before = (await getLead(db, lead.id, now))!.lead.engagement;
    await changeMessage(db, business, first.id, { action: "reply", body: "Yes please", opted_out: false }, now);
    expect((await messagesOf(id)).map((m) => m.status)).toEqual(["replied", "cancelled"]);
    expect((await db.get("sequences", id))!.status).toBe("completed");
    expect((await getLead(db, lead.id, now))!.lead.engagement).toBeGreaterThan(before);
  });

  it("respect an opt-out everywhere", async () => {
    const { id } = (await draft())!;
    await approveSequence(db, id, now);
    const [first] = await messagesOf(id);
    await changeMessage(db, business, first.id, { action: "send", via: "demo" }, now);
    await changeMessage(db, business, first.id, { action: "reply", body: "Stop", opted_out: true }, now);
    expect((await messagesOf(id))[1].status).toBe("cancelled");
    expect((await getLead(db, lead.id, now))!.lead.engagement).toBe(0);
    await expect(draft()).rejects.toThrow(/asked not to be contacted/);
    expect((await followupBoard(db, business, later(30))).quiet.map((l) => l.id)).not.toContain(lead.id);
  });

  it("cancel a scheduled message if the lead opted out some other way", async () => {
    const { id } = (await draft())!;
    await approveSequence(db, id, now);
    await db.insert("lead_activities", [{ lead_id: lead.id, type: "opted_out" }]);
    await runDue(db, business, later(9));
    expect((await messagesOf(id)).every((m) => m.status === "cancelled")).toBe(true);
  });

  it("can be edited while waiting, but not into the past or after sending", async () => {
    const { id } = (await draft())!;
    const [first] = await messagesOf(id);
    const edit = (at: Date) => changeMessage(db, business, first.id, { action: "edit", subject: null, body: "New text", scheduled_at: at.toISOString() }, now);
    expect(await edit(later(1))).toMatchObject({ body: "New text", status: "draft" });
    await expect(edit(later(-1))).rejects.toThrow(/future/);
    await stopSequence(db, id);
    await expect(edit(later(1))).rejects.toThrow(/already/);
    expect((await db.get("sequences", id))!.status).toBe("cancelled");
  });

  it("refuse channels the lead can't be reached on", async () => {
    await db.update("leads", lead.id, { phone: null });
    await expect(draft()).rejects.toThrow(/can't be reached/);
  });
});

describe("sending for real", () => {
  const email = { ...message, channel: "email" as const, subject: "Your poster" };
  beforeEach(async () => { // Only this test's messages may be due.
    for (const m of await db.list("followup_messages")) await db.remove("followup_messages", m.id);
  });
  const approved = async (messages: object[]) => {
    await db.update("leads", lead.id, { email: "riya@example.com", do_not_email: false });
    const { id } = (await draftFollowups(db, business, { lead_id: lead.id, goal: "Get a reply", channels: ["whatsapp", "email"], count: messages.length }, now, [says(...messages)]))!;
    await approveSequence(db, id, now);
    return id;
  };

  it("records how the owner sent it, and puts it on the timeline", async () => {
    const id = await approved([message, email]);
    const [whatsapp, mail] = await messagesOf(id);
    expect(await changeMessage(db, business, whatsapp.id, { action: "send", via: "whatsapp_link" }, now)).toMatchObject({ status: "sent", channel_action: "whatsapp_link" });
    expect((await getLead(db, lead.id, now))!.activities.some((a) => a.type === "message_sent" && a.channel === "whatsapp")).toBe(true);
    await expect(changeMessage(db, business, whatsapp.id, { action: "send", via: "copied" }, now)).rejects.toThrow(/already sent/);
    expect(await changeMessage(db, business, mail.id, { action: "send", via: "mailto" }, now)).toMatchObject({ status: "sent", channel_action: "mailto" });
    expect((await db.get("sequences", id))!.status).toBe("completed");
    expect(await changeMessage(db, business, whatsapp.id, { action: "reply", body: "Yes", opted_out: false }, now)).toMatchObject({ status: "replied" });
  });

  it("emails a due message when email is set up, but never for the sample business", async () => {
    const own = { ...business, is_demo: false };
    const mail = vi.fn(async () => {});
    const id = await approved([email]);
    expect(await runDue(db, own, later(2), mail)).toEqual({ sent: 1, ready: 0, failed: 0, cancelled: 0 });
    expect(mail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: "riya@example.com", subject: "Your poster", text: message.body }));
    expect((await messagesOf(id))[0]).toMatchObject({ status: "sent", channel_action: "resend" });
    const second = await approved([email]);
    await runDue(db, business, later(2), mail);
    expect(mail).toHaveBeenCalledTimes(1);
    expect((await messagesOf(second))[0]).toMatchObject({ status: "sent_mock", channel_action: null });
    const [third] = await messagesOf(await approved([email]));
    await expect(changeMessage(db, business, third.id, { action: "send", via: "resend" }, now, mail)).rejects.toThrow(/can't be emailed/);
  });

  it("sends a message once, even when two runs and a click come at the same moment", async () => {
    const own = { ...business, is_demo: false };
    const mail = vi.fn(async () => { await new Promise((r) => setTimeout(r, 5)); });
    const id = await approved([email]);
    const [m] = await messagesOf(id);
    const runs = await Promise.allSettled([
      runDue(db, own, later(2), mail), runDue(db, own, later(2), mail),
      changeMessage(db, own, m.id, { action: "send", via: "resend" }, later(2), mail),
    ]);
    expect(mail).toHaveBeenCalledTimes(1);
    expect(runs.filter((r) => r.status === "rejected")).toHaveLength(1);
    const sent = (await db.list("lead_activities", { eq: { lead_id: lead.id, type: "message_sent" } })).filter((a) => a.body.includes(email.body));
    expect(sent).toHaveLength(1);
  });

  it("leaves an email for the owner when no email service is set up", async () => {
    const id = await approved([email]);
    expect(await runDue(db, { ...business, is_demo: false }, later(2), null)).toMatchObject({ sent: 0, ready: 1 });
    expect((await messagesOf(id))[0].status).toBe("due");
  });

  it("never sends again by itself after a send was cut off", async () => {
    const own = { ...business, is_demo: false };
    const id = await approved([email]);
    const [m] = await messagesOf(id);
    await db.update("followup_messages", m.id, { status: "sending", claimed_at: later(2).toISOString() });
    const mail = vi.fn(async () => {});
    const minutes = (n: number) => new Date(later(2).getTime() + n * 60_000);
    expect(await runDue(db, own, minutes(5), mail)).toMatchObject({ failed: 0 });
    expect(await runDue(db, own, minutes(11), mail)).toMatchObject({ failed: 1 });
    expect(mail).not.toHaveBeenCalled();
    expect((await messagesOf(id))[0]).toMatchObject({ status: "failed", error: expect.stringMatching(/cut off/) });
  });

  it("keeps a message that couldn't be emailed, says why, and lets the owner try again", async () => {
    const own = { ...business, is_demo: false };
    const id = await approved([email]);
    const down = async () => { throw new Error("The email service refused this message: over quota"); };
    expect(await runDue(db, own, later(2), down)).toMatchObject({ sent: 0, failed: 1 });
    const [failed] = await messagesOf(id);
    expect(failed).toMatchObject({ status: "failed", error: expect.stringContaining("over quota") });
    expect((await db.get("sequences", id))!.status).toBe("active");
    expect((await getLead(db, lead.id, now))!.activities.some((a) => a.type === "message_sent" && a.body.includes(message.body))).toBe(false);
    expect(await changeMessage(db, own, failed.id, { action: "send", via: "resend" }, later(2), async () => {})).toMatchObject({ status: "sent", error: null });
  });
});

describe("demo follow-ups", () => {
  it("include every state, with sent messages on the timeline in order", async () => {
    const board = await followupBoard(db, business, now);
    expect([board.drafts.length, board.running.length]).toEqual([3, 5]);
    expect([board.overdue, board.ready.length]).toEqual([0, 2]);
    for (const s of board.running) for (const m of s.messages.filter((m) => m.status === "sent_mock")) {
      const acts = await db.list("lead_activities", { eq: { lead_id: s.lead_id } });
      expect(acts.some((a) => a.occurred_at === m.scheduled_at)).toBe(true);
      expect(acts.find((a) => a.type === "created")!.occurred_at < m.scheduled_at!).toBe(true);
    }
    // 168 from the last 30 days, and 8 who asked around Makar Sankranti last year, half of whom bought.
    expect((await listLeads(db, now)).length).toBe(176);
  });
});

describe("promised delivery times", () => {
  const check = (text: string) => proseProblem(text, { prices: [] });
  it.each([
    "It typically ships within 3-5 business days after your go-ahead.", "Your poster will be ready in a week.", "We can deliver in 2 days.", "Printing takes about 24 hours.", "Give us 5 working days.",
  ])("blocks %s", (text) => expect(check(text)).toMatch(/delivery time/));
  it.each([
    "Your fest is in two weeks. Want us to start on the design?", "You asked about delivery time.", "Ready to print? Reply yes.",
  ])("allows %s", (text) => expect(check(text)).toBeNull());
});

describe("questions only the owner can answer", () => {
  const check = (body: string) => checkDraft([{ ...message, body }], { channels: ["whatsapp"], count: 1, prices: [299] });
  it.each([
    "I'll get back to you on that.", "We'll come back with the details.", "We are working on your quote.", "Let me look into it.", "We'll let you know soon.", "We'll check and let you know.", "More details to follow.",
  ])("blocks stalling: %s", (text) => expect(check(text)).toMatch(/open_questions/));
  it.each(["Let us know which size you want.", "Come back any time you're ready.", "Still working out which size suits the wall?"])("allows: %s", (text) => expect(check(text)).toBeNull());

  it("are kept with the drafts for the owner", async () => {
    const provider: Provider = { name: "fake", model: () => "fake", available: () => true, complete: async () => JSON.stringify({ messages: [message], open_questions: ["They asked if you print on cloth"] }) };
    const sequence = await draftFollowups(db, business, { lead_id: lead.id, goal: "Get a reply", channels: ["whatsapp"], count: 1 }, now, [provider]);
    expect(sequence!.open_questions).toEqual(["They asked if you print on cloth"]);
  });
});

describe("amounts a message may state", () => {
  it("are list prices, and a price times a quantity the lead gave, but never our own estimate", async () => {
    const detail = (await getLead(db, lead.id, now))!;
    const price = business.products[0].price;
    const activity = (type: "created" | "site_visit", body: string) => ({ ...detail.activities[0], type, body });
    const allowed = allowedPrices(business, { lead: { ...detail.lead, interest: "Posters", est_value: 98_765 }, activities: [activity("created", `40 × A3 poster, needed by 10 Jan. ₹777 at list price`), activity("site_visit", "Viewed 17 pages")] });
    expect(allowed).toContain(price);
    expect(allowed).toContain(price * 40);
    for (const wrong of [98_765, price * 17, price * 777]) expect(allowed).not.toContain(wrong);
  });
});
