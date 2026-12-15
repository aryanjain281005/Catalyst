import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, Campaign } from "@/lib/data/types";
import { CHAT_EXAMPLE, INSTAGRAM_CHAT_EXAMPLE } from "@/lib/llm/examples";
import type { Provider } from "@/lib/llm/providers";
import { ENQUIRIES_PER_TEN_MINUTES } from "@/lib/limits";
import { getCampaign, logResults, resultsSchema } from "@/lib/services/campaigns";
import { chatSchema, checkChat, hideContacts, readChat } from "@/lib/services/chat-intake";
import { referralCode, referralStats } from "@/lib/services/after-sale";
import { ENQUIRIES_PER_HOUR, enquirySchema, takeEnquiry } from "@/lib/services/enquiry";
import { createLead, importLeads, newLeadSchema } from "@/lib/services/leads";
import { campaignCode, isSlug, newSlug } from "@/lib/slug";

const shop = vi.hoisted(() => ({ current: null as unknown }));
const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("@/lib/public-shop", () => ({ publicShop: async (slug: string) => (slug === "imposter" ? shop.current : null) }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (work: () => unknown) => { later.push(work); } }));
import { POST } from "@/app/api/public/leads/route";

let db: Db;
let business: Business;
let fest: Campaign;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore());
  business = (await store.find())!;
  db = store.db(business.id);
  shop.current = { business, db };
  later.length = 0;
  fest = (await db.list("campaigns", { eq: { code: "FEST" } }))[0];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
const product = () => business.products[0];
const form = (extra: object = {}) => ({ slug: "imposter", code: "fest", name: "Nila Varma", phone: "9000012345", product: product().name, quantity: "40", needed_by: "2099-01-10", details: "Matt finish", found: "instagram", buyer_type: "student_club", ...extra });
let visitor = 0;
const post = async (body: object, ip = `10.0.0.${++visitor}`) => {
  const r = await POST(new Request("http://x/api/public/leads", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) }));
  return [r.status, await r.json()] as const;
};

describe("the public enquiry form", () => {
  it("creates a lead that belongs to the campaign and gets a score", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ model_version: "t", scores: [{ fit: 71, basis: "source_only", factors: [] }] }));
    expect(await post(form())).toEqual([200, { ok: true }]);
    const [lead] = await db.list("leads", { eq: { name: "Nila Varma" } });
    expect(lead).toMatchObject({ origin: "landing_page", campaign_id: fest.id, source: "instagram", interest: product().name, est_value: product().price * 40, buyer_type: "student_club", visits: null });
    const [activity] = await db.list("lead_activities", { eq: { lead_id: lead.id } });
    expect(activity.body).toMatch(/40 × .*needed by.*from the campaign .*\n"Matt finish"/);
    expect((await getCampaign(db, fest.id))!.leads[0].id).toBe(lead.id);
    expect(later).toHaveLength(1);
    await later[0]();
    expect(await db.list("lead_scores", { eq: { lead_id: lead.id } })).toHaveLength(1);
  });

  it("keeps the lead but credits nobody when the code is wrong or the campaign is a draft", async () => {
    await post(form({ code: "NOPE" }));
    await db.update("campaigns", fest.id, { status: "draft" });
    await post(form({ name: "Ravi", phone: "9000012346" }));
    const leads = await db.list("leads", { in: { name: ["Nila Varma", "Ravi"] } });
    expect(leads.map((l) => l.campaign_id)).toEqual([null, null]);
  });

  it("credits the customer whose referral link brought the lead, and keeps whether they agreed to reminders", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ model_version: "t", scores: [{ fit: 60, basis: "source_only", factors: [] }] }));
    const [friend] = await db.list("leads", { eq: { status: "won" } });
    const ref = await referralCode(db, friend.id);
    const before = (await referralStats(db, friend.id)).enquiries;
    expect(await post(form({ ref: ref.toLowerCase(), marketing_ok: true }))).toEqual([200, { ok: true }]);
    const [lead] = await db.list("leads", { eq: { name: "Nila Varma" } });
    expect(lead).toMatchObject({ referred_by: friend.id, marketing_ok: true });
    const [activity] = await db.list("lead_activities", { eq: { lead_id: lead.id } });
    expect(activity.body).toContain(`sent by ${friend.name}`);
    expect((await referralStats(db, friend.id)).enquiries).toBe(before + 1);
  });

  it("ignores a referral code that matches nobody or isn't a code, and reminders are off unless ticked", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ model_version: "t", scores: [{ fit: 60, basis: "source_only", factors: [] }] }));
    expect((await post(form({ ref: "ZZZZZZ" })))[0]).toBe(200);
    expect((await post(form({ name: "Ravi", phone: "9000012346", ref: "<script>", marketing_ok: "yes" })))[0]).toBe(200);
    const leads = await db.list("leads", { in: { name: ["Nila Varma", "Ravi"] } });
    expect(leads.map((l) => [l.referred_by, l.marketing_ok])).toEqual([[null, false], [null, false]]);
  });

  it("adds to the timeline of someone we know, changes nothing else, and doesn't tell the visitor", async () => {
    const [known] = (await db.list("leads")).filter((l) => l.phone);
    const count = (await db.list("leads")).length;
    expect(await post(form({ name: "Someone Else", phone: known.phone }))).toEqual([200, { ok: true }]);
    expect(await db.list("leads")).toHaveLength(count);
    expect(await db.get("leads", known.id)).toEqual(known);
    expect((await db.list("lead_activities", { eq: { lead_id: known.id } })).some((a) => a.body.startsWith("Filled in your enquiry form again"))).toBe(true);
  });

  it("drops what a program filled in, but answers as usual", async () => {
    const count = (await db.list("leads")).length;
    expect(await post(form({ fax_number: "123" }))).toEqual([200, { ok: true }]);
    expect(await db.list("leads")).toHaveLength(count);
  });

  it.each([
    ["no way to reply", { phone: "" }, /email|phone/i], ["a short phone number", { phone: "12345" }, /10 to 15/], ["no name", { name: " " }, /name/],
    ["no product", { product: "" }, /Choose what/], ["a bad quantity", { quantity: "0" }, /1 or more/], ["no answer to how they found us", { found: "" }, /found us/],
  ])("refuses %s", async (_, change, message) => {
    expect(await post(form(change))).toEqual([400, { error: expect.stringMatching(message) }]);
  });

  it("answers 404 for a form that doesn't exist", async () => {
    expect((await post(form({ slug: "other-shop" })))[0]).toBe(404);
  });

  it("stops one network that keeps sending, and a flood from many", async () => {
    for (let i = 0; i < ENQUIRIES_PER_TEN_MINUTES; i++) expect((await post(form(), "9.9.9.9"))[0]).toBe(200);
    expect((await post(form(), "9.9.9.9"))[0]).toBe(429);
    await db.insert("leads", Array.from({ length: ENQUIRIES_PER_HOUR }, (_, i) => ({ name: `P${i}`, phone: `80000${10_000 + i}`, source: "website" as const, origin: "landing_page" as const })));
    expect((await post(form({ phone: "9000019999" })))[0]).toBe(429);
  });

  it("uses the visitor's own words, not a price, for something off the list", async () => {
    const { lead } = await takeEnquiry(db, business, enquirySchema.parse(form({ product: "Gold statue", details: "A 6 ft banner" })));
    expect(lead).toMatchObject({ interest: "A 6 ft banner", est_value: 0 });
  });
});

describe("campaign links", () => {
  it("make short unique codes and readable addresses", () => {
    expect(campaignCode("Fest season bulk prints", [])).toBe("FEST");
    expect(campaignCode("The fest", ["FEST", "FEST2"])).toBe("FEST3");
    expect(campaignCode("दीवाली", [])).toBe("PROMO");
    for (const name of ["Riya's Café", "दुकान", "--", "x".repeat(200)]) expect(isSlug(newSlug(name)), name).toBe(true);
    expect(newSlug("Riya's Café")).toMatch(/^riyas-cafe-[0-9a-f]{6}$/);
  });

  it("match an imported campaign by name or code, and say when there is none", async () => {
    const row = (name: string, phone: string, campaign: string) => ({ name, phone, source: "instagram", campaign });
    const result = await importLeads(db, [row("A", "9111100001", "fest"), row("B", "9111100002", fest.name.toUpperCase()), row("C", "9111100003", "Nope"), row("D", "9111100004", "")]);
    const leads = await db.list("leads", { in: { name: ["A", "B", "C", "D"] } });
    expect(Object.fromEntries(leads.map((l) => [l.name, l.campaign_id]))).toEqual({ A: fest.id, B: fest.id, D: null });
    expect(JSON.stringify(result)).toContain('no campaign called \\"Nope\\"');
  });

  it("refuse a campaign of another business", async () => {
    await expect(createLead(db, newLeadSchema.parse({ name: "A", phone: "9111100009", source: "website", campaign_id: crypto.randomUUID() }))).rejects.toThrow(/no longer exists/);
  });
});

describe("logged results", () => {
  const entry = { day: "2026-12-01", spend: "500", impressions: "1000", clicks: "40" };
  const now = new Date("2026-12-14T06:30:00Z");
  it("add to the campaign, and a second save of a day replaces the first", async () => {
    const [old] = await db.list("campaign_metrics", { eq: { campaign_id: fest.id, day: entry.day } });
    if (old) await db.remove("campaign_metrics", old.id);
    const base = (await getCampaign(db, fest.id))!.results;
    await logResults(db, fest.id, resultsSchema.parse({ ...entry, spend: "9999" }), now);
    await logResults(db, fest.id, resultsSchema.parse(entry), now);
    const after = (await getCampaign(db, fest.id))!.results;
    expect(after.spend - base.spend).toBe(500);
    expect(after.clicks - base.clicks).toBe(40);
  });
  it("refuse a day in the future, a draft, and numbers below zero", async () => {
    await expect(logResults(db, fest.id, resultsSchema.parse({ ...entry, day: "2026-12-20" }), now)).rejects.toThrow(/hasn't happened/);
    expect(resultsSchema.safeParse({ ...entry, clicks: "-1" }).success).toBe(false);
    await db.update("campaigns", fest.id, { status: "draft" });
    await expect(logResults(db, fest.id, resultsSchema.parse(entry), now)).rejects.toThrow(/Launch/);
  });
});

describe("a pasted chat", () => {
  const found = { name: "Nila Varma", phone: "PHONE_1", email: "", product: "", wants: "A3 posters", quantity: 40, needed_by: "10 January", buyer_type: "student_club", found_through: "unknown" };
  let seen = "";
  const says = (...replies: object[]): Provider => ({
    name: "fake", model: () => "fake", available: () => true,
    complete: async (request) => { seen = JSON.stringify(request); return JSON.stringify(replies.length > 1 ? replies.shift() : replies[0]); },
  });
  const read = (provider: Provider, text = CHAT_EXAMPLE) => readChat(db, business, chatSchema.parse({ text }), [provider]);

  it("fills in the form without saving a lead or showing the number to the AI", async () => {
    const count = (await db.list("leads")).length;
    const a3 = business.products.find((p) => p.name.includes("A3"))!;
    const draft = await read(says({ ...found, product: a3.name }));
    expect(draft).toMatchObject({ name: "Nila Varma", phone: "00000 12345", interest: a3.name, est_value: a3.price * 40, source: "whatsapp", buyer_type: "student_club" });
    expect(draft.note).toContain("Needed by: 10 January");
    expect(seen).not.toContain("00000 12345");
    expect(await db.list("leads")).toHaveLength(count);
  });

  it("asks again when the AI makes something up", async () => {
    const draft = await read(says({ ...found, phone: "9876543210" }, { ...found, quantity: 400 }, found));
    expect(draft.phone).toBe("00000 12345");
  });

  it("catches every kind of invented detail", () => {
    const { hidden, contacts } = hideContacts(CHAT_EXAMPLE);
    const problem = (change: object) => checkChat({ ...found, ...change } as Parameters<typeof checkChat>[0], hidden, contacts, ["Poster"]);
    expect(problem({})).toBeNull();
    for (const [change, message] of [
      [{ name: "Nila Sharma" }, "name"], [{ phone: "PHONE_2" }, "phone marker"], [{ email: "PHONE_1" }, "email marker"],
      [{ product: "Mug" }, "product list"], [{ quantity: 41 }, "41"], [{ needed_by: "12 January" }, "12 January"],
    ] as const) expect(problem(change), message).toContain(message);
  });

  it("hides every contact and leaves prices and dates alone", () => {
    const { hidden, contacts } = hideContacts("Call +91 98765 43210 or 9876501234, mail a.b@x.co.in. ₹1,299 for 40, 10/01/2027");
    expect(hidden).toBe("Call PHONE_1 or PHONE_2, mail EMAIL_1. ₹1,299 for 40, 10/01/2027");
    expect(Object.fromEntries(contacts)).toEqual({ PHONE_1: "+91 98765 43210", PHONE_2: "9876501234", EMAIL_1: "a.b@x.co.in" });
  });

  it("reads an Instagram chat that only has a username", async () => {
    const wall = business.products.find((p) => /wall/i.test(p.name))!;
    const provider = says({ ...found, name: "", phone: "", instagram: "USERNAME_1", product: wall.name, wants: "", quantity: 2, needed_by: "5 January", buyer_type: "unknown" });
    const draft = await readChat(db, business, chatSchema.parse({ text: INSTAGRAM_CHAT_EXAMPLE, channel: "instagram" }), [provider]);
    expect(draft).toMatchObject({ name: "", instagram: "@nila.prints.demo", interest: wall.name, est_value: wall.price * 2, source: "instagram" });
    expect(seen).toContain("USERNAME_1");
    expect(seen).toContain("come from the app, not from the customer");
    expect(seen).not.toContain("nila.prints.demo");
    expect(newLeadSchema.parse({ ...draft, name: "Nila" })).toMatchObject({ instagram: "nila.prints.demo", phone: null });
  });

  it("hides usernames but not email addresses twice", () => {
    const { hidden, contacts } = hideContacts("@asha_k. wrote from asha@x.co.in, ask @asha_k or @b.k");
    expect(hidden).toBe("USERNAME_1. wrote from EMAIL_1, ask USERNAME_1 or USERNAME_2");
    expect(contacts.get("USERNAME_2")).toBe("@b.k");
  });

  it("says so when there is no customer in the text", async () => {
    await expect(read(says({ ...found, name: "", phone: "", wants: "", quantity: 0, needed_by: "" }))).rejects.toThrow(/couldn't find a customer/);
  });
});
