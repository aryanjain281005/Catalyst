import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/webhooks/instagram/route";
import { readLeads } from "@/lib/csv";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import { instagramLink } from "@/lib/outreach";
import { draftFollowups } from "@/lib/services/followups";
import { createLead, newLeadSchema } from "@/lib/services/leads";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const lead = { name: "Nila", source: "instagram", interest: "Photo wall set" };
const extras = { anyway: false, origin: "chat" as const, note: "" };

describe("an Instagram username", () => {
  it.each(["@Nila.Prints", "nila.prints", "https://www.instagram.com/nila.prints/?hl=en", "instagram.com/nila.prints"])("is read from %s", (typed) =>
    expect(newLeadSchema.parse({ ...lead, instagram: typed }).instagram).toBe("nila.prints"));
  it("must look like one, and is enough to reach a lead", () => {
    expect(newLeadSchema.safeParse({ ...lead, instagram: "not a name" }).success).toBe(false);
    expect(newLeadSchema.safeParse(lead).error!.issues[0].message).toMatch(/Instagram name/);
  });
  it("finds a person who is already there", async () => {
    await createLead(db, newLeadSchema.parse({ ...lead, instagram: "nila.prints" }), extras);
    await expect(createLead(db, newLeadSchema.parse({ ...lead, name: "N", instagram: "@NILA.prints" }), extras)).rejects.toThrow();
  });
  it("can be imported without an email or phone", () => {
    const read = readLeads("Name,Insta\nNila,@nila.prints");
    expect("rows" in read && read.rows[0]).toMatchObject({ name: "Nila", instagram: "@nila.prints" });
  });
  it("gives follow-ups a channel, and a link that opens the chat", async () => {
    await createLead(db, newLeadSchema.parse({ ...lead, instagram: "nila.prints" }), extras);
    const saved = (await db.list("leads")).find((l) => l.instagram === "nila.prints")!;
    const provider = { name: "fake", model: () => "fake", available: () => true, complete: async () => JSON.stringify({ messages: [{ channel: "instagram", days_from_now: 0, time_of_day: "morning", subject: "", body: "Hi Nila, which photos are you thinking of?" }], open_questions: [] }) };
    const sequence = (await draftFollowups(db, business, { lead_id: saved.id, goal: "Get a reply", channels: ["instagram", "whatsapp"], count: 1 }, now, [provider]))!;
    expect(await db.list("followup_messages", { eq: { sequence_id: sequence.id } })).toMatchObject([{ channel: "instagram" }]);
    expect(instagramLink("nila.prints")).toBe("https://ig.me/m/nila.prints");
  });
});

describe("the Instagram webhook", () => {
  const address = "http://localhost/api/webhooks/instagram";
  const on = () => { vi.stubEnv("INSTAGRAM_WEBHOOK", "true"); vi.stubEnv("INSTAGRAM_VERIFY_TOKEN", "verify-test"); vi.stubEnv("INSTAGRAM_APP_SECRET", "secret-test"); };
  const sign = (body: string, secret = "secret-test") => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  const send = (body: string, signature = sign(body)) => POST(new Request(address, { method: "POST", body, headers: { "x-hub-signature-256": signature } }));
  const event = (message?: object) => ({ sender: { id: "1" }, recipient: { id: "2" }, timestamp: now.getTime(), message });
  const good = JSON.stringify({ object: "instagram", entry: [{ id: "2", time: 1, messaging: [event({ mid: "a", text: "How much?" }), event({ mid: "b", text: "₹299", is_echo: true }), event({ mid: "c" }), event()] }] });

  it("is off unless it is switched on and has both secrets", async () => {
    expect((await send(good)).status).toBe(404);
    on(); vi.stubEnv("INSTAGRAM_APP_SECRET", "");
    expect((await send(good)).status).toBe(404);
    expect((await GET(new Request(address))).status).toBe(404);
  });
  it("answers Meta's check only with the right token", async () => {
    on();
    const ask = (token: string) => GET(new Request(`${address}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`));
    expect(await (await ask("verify-test")).text()).toBe("42");
    expect((await ask("wrong")).status).toBe(403);
  });
  it("refuses anything Meta didn't sign", async () => {
    on();
    expect((await send(good, "")).status).toBe(401);
    expect((await send(good, sign(good, "other"))).status).toBe(401);
    expect((await send(`${good} `, sign(good))).status).toBe(401);
  });
  it("reads what customers wrote and says that nothing was saved", async () => {
    on();
    expect(await (await send(good)).json()).toEqual({ read: 1, saved: 0 });
    expect((await send("nonsense")).status).toBe(400);
    expect((await send(JSON.stringify({ object: "page", entry: [] }))).status).toBe(400);
  });
});
