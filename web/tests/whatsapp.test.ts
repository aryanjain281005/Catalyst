import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/webhooks/whatsapp/route";
import { createDemoStore, demoBusinessStore, demoStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import { signatureFor } from "@/lib/meta-webhook";
import { refreshActions } from "@/lib/services/actions";
import { createLead, newLeadSchema } from "@/lib/services/leads";
import { playSample, sampleWebhook } from "@/lib/services/whatsapp-demo";
import { readWhatsApp, saveWhatsApp, SAMPLE_NUMBER_ID } from "@/lib/services/whatsapp-webhook";

const now = new Date("2026-12-15T06:30:00Z");
const SECRET = "test-app-secret";
const at = (minutesAgo: number) => String(Math.floor(now.getTime() / 1000) - minutesAgo * 60);
let db: Db;
let business: Business;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

const webhook = (field: string, value: object) => ({
  object: "whatsapp_business_account",
  entry: [{ id: "1", changes: [{ field, value: { messaging_product: "whatsapp", metadata: { display_phone_number: "910000000000", phone_number_id: SAMPLE_NUMBER_ID }, ...value } }] }],
});
const text = (from: string, id: string, minutesAgo: number, body: string, extra = {}) => ({ from, id, timestamp: at(minutesAgo), type: "text", text: { body }, ...extra });

describe("reading Meta's webhook", () => {
  it("keeps customers' texts and media, and the owner's replies from the Business app, oldest first", () => {
    const events = readWhatsApp({
      ...webhook("messages", {
        contacts: [{ wa_id: "919800000001", profile: { name: " Asha " } }],
        messages: [
          text("919800000001", "m2", 5, "A3 please"),
          { from: "919800000001", id: "m1", timestamp: at(9), type: "image", image: { id: "x" } },
          { from: "919800000001", id: "m3", timestamp: at(4), type: "reaction", reaction: { emoji: "👍", message_id: "m2" } },
        ],
        statuses: [{ id: "old", status: "read", timestamp: at(8), recipient_id: "919800000001" }],
      }),
    });
    expect(events).toEqual([
      expect.objectContaining({ id: "m1", direction: "in", kind: "media", body: "image omitted", name: "Asha", customer: "919800000001" }),
      expect.objectContaining({ id: "m2", direction: "in", kind: "text", body: "A3 please", sent_at: new Date((Number(at(5))) * 1000).toISOString() }),
    ]);
    const echo = readWhatsApp(webhook("smb_message_echoes", { message_echoes: [text("910000000000", "e1", 3, "Yes, ₹299", { to: "919800000001" })] }));
    expect(echo).toEqual([expect.objectContaining({ id: "e1", direction: "out", customer: "919800000001", body: "Yes, ₹299" })]);
    expect(readWhatsApp(webhook("account_update", { messages: [text("1", "z", 1, "hi")] }))).toEqual([]);
    // A number for the time works too, and an echo without a phone number (a username) is left out.
    const numeric = readWhatsApp(webhook("smb_message_echoes", { message_echoes: [{ ...text("910000000000", "e2", 2, "Sent"), timestamp: Number(at(2)), to: "919800000001" }, text("910000000000", "e3", 1, "Hi")] }));
    expect(numeric).toEqual([expect.objectContaining({ id: "e2", sent_at: new Date(Number(at(2)) * 1000).toISOString() })]);
  });

  it("turns away anything that isn't a WhatsApp webhook", () => {
    expect(readWhatsApp({ object: "instagram", entry: [] })).toBeNull();
    expect(readWhatsApp(webhook("messages", { messages: [{ from: "1", id: "x", timestamp: "soon", type: "text" }] }))).toBeNull();
  });
});

describe("saving messages", () => {
  it("adds a new customer as a lead that wrote to the number, waiting for the chat reader and on Today", async () => {
    const result = await playSample(now, async (id) => (id === SAMPLE_NUMBER_ID ? { db, business } : null));
    const [lead] = await db.list("leads", { eq: { name: "Ritika Sood" } });
    expect(result).toEqual({ read: 3, added: 3, leads: 1, stopped: 0, unknown_numbers: 0, lead_ids: [lead.id] });
    expect(lead).toMatchObject({ origin: "whatsapp", source: "whatsapp", status: "new", phone: "+910000099001" });
    expect((await db.list("lead_activities", { eq: { lead_id: lead.id, type: "created" } }))[0].body).toBe("Wrote to your WhatsApp number");
    expect(await db.list("lead_scores", { eq: { lead_id: lead.id } })).toHaveLength(1);
    const [talk] = await db.list("conversations", { eq: { lead_id: lead.id } });
    expect(talk.unread_since).toBeTruthy();
    expect((await db.list("messages", { eq: { conversation_id: talk.id } })).map((m) => m.kind)).toEqual(["text", "media", "text"]);
    await refreshActions(db, now);
    expect(await db.list("actions", { eq: { lead_id: lead.id } })).toMatchObject([{ kind: "new_enquiry", status: "open" }]);
    // Played again, Meta's ids say it is all here already.
    expect(await playSample(now, async () => ({ db, business }))).toMatchObject({ added: 0, leads: 0 });
  });

  it("puts messages on the customer already known by phone, records the owner's reply, and stops follow-ups when they answer", async () => {
    const { lead } = await createLead(db, newLeadSchema.parse({ name: "Kabir Rao", phone: "+91 98000 00077", source: "instagram" }));
    const sequence = (await db.insert("sequences", [{ lead_id: lead.id, goal: "Get a reply", status: "active", created_at: new Date(now.getTime() - 3_600_000 * 5).toISOString() }]))[0];
    const events = [
      ...readWhatsApp(webhook("smb_message_echoes", { message_echoes: [text("910000000000", "out1", 60, "Hi Kabir, the A2 is ₹499", { to: "919800000077" })] }))!,
      ...readWhatsApp(webhook("messages", { contacts: [{ wa_id: "919800000077", profile: { name: "K" } }], messages: [text("919800000077", "in1", 10, "Great, call me on 98000 00077")] }))!,
    ];
    expect(await saveWhatsApp(db, business, events)).toEqual({ added: 2, leads: 0, stopped: 1, lead_ids: [lead.id] });
    const saved = (await db.get("leads", lead.id))!;
    expect(saved).toMatchObject({ status: "contacted", last_contacted_at: events[0].sent_at });
    const [talk] = await db.list("conversations", { eq: { lead_id: lead.id } });
    const messages = await db.list("messages", { eq: { conversation_id: talk.id } });
    expect(messages.map((m) => m.direction)).toEqual(["out", "in"]);
    expect(messages[1].body).not.toContain("98000 00077");
    expect((await db.get("sequences", sequence.id))!.status).not.toBe("active");
    expect(await db.list("lead_activities", { eq: { lead_id: lead.id, type: "reply_received" } })).toHaveLength(1);
  });
});

describe("the webhook address", () => {
  const post = (body: string, signature: string | null) =>
    POST(new Request("http://localhost/api/webhooks/whatsapp", { method: "POST", body, headers: signature ? { "x-hub-signature-256": signature } : {} }));
  const on = () => {
    vi.stubEnv("APP_MODE", "demo");
    vi.stubEnv("WHATSAPP_WEBHOOK", "true");
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify-me");
    vi.stubEnv("WHATSAPP_APP_SECRET", SECRET);
  };

  it("is off until it is switched on and both secrets are set", async () => {
    vi.stubEnv("WHATSAPP_WEBHOOK", "true");
    vi.stubEnv("WHATSAPP_APP_SECRET", SECRET);
    expect((await post("{}", null)).status).toBe(404);
    expect((await GET(new Request("http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1"))).status).toBe(404);
  });

  it("answers Meta's check with its challenge, only for the right token", async () => {
    on();
    const check = (token: string) => GET(new Request(`http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=4321`));
    const ok = await check("verify-me");
    expect([ok.status, await ok.text()]).toEqual([200, "4321"]);
    expect((await check("guess")).status).toBe(403);
  });

  it("saves a signed delivery once, however often Meta repeats it, and refuses a wrong signature", async () => {
    on();
    const body = JSON.stringify(sampleWebhook());
    const store = demoStore();
    const before = store.data.messages.length;
    expect((await post(body, signatureFor(body, "another-secret"))).status).toBe(401);
    expect((await post(body, null)).status).toBe(401);
    // A signature for other bytes fails too, so a changed body is refused.
    expect((await post(body.replace("Ritika", "Ritiko"), signatureFor(body, SECRET))).status).toBe(401);
    expect(store.data.messages.length).toBe(before);

    const first = await post(body, signatureFor(body, SECRET));
    expect([first.status, await first.json()]).toEqual([200, { read: 3, added: 3, leads: 1, stopped: 0, unknown_numbers: 0 }]);
    const again = await post(body, signatureFor(body, SECRET));
    expect(await again.json()).toMatchObject({ read: 3, added: 0, leads: 0 });
    expect(store.data.messages.length).toBe(before + 3);
  });

  it("leaves messages for numbers no shop has, and says when the body isn't a webhook", async () => {
    on();
    const body = JSON.stringify(sampleWebhook()).replaceAll(SAMPLE_NUMBER_ID, "999999999999");
    expect(await (await post(body, signatureFor(body, SECRET))).json()).toMatchObject({ read: 3, added: 0, unknown_numbers: 1 });
    const junk = '{"object":"page"}';
    expect((await post(junk, signatureFor(junk, SECRET))).status).toBe(400);
    expect((await post("not json", signatureFor("not json", SECRET))).status).toBe(400);
  });
});
