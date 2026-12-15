import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import { morningPayload, savePushSubscription, sendMorningPush, subscriptionSchema, type Sender } from "@/lib/push";

const morning = new Date("2026-12-14T03:01:00Z"); // 8:31 in India
const sub = (n: number) => subscriptionSchema.parse({ endpoint: `https://push.example.test/${n}`, keys: { p256dh: "k".repeat(40), auth: "a".repeat(16) } });

describe("the morning reminder", () => {
  let db: Db, business: Business;
  beforeEach(async () => {
    const store = demoBusinessStore(createDemoStore(morning));
    business = (await store.find())!;
    db = store.db(business.id);
  });

  it("is off without a sender, and waits until 8:30", async () => {
    await savePushSubscription(db, sub(1));
    const send = vi.fn<Sender>(async () => 201);
    expect(await sendMorningPush(db, business, morning, null)).toBe(0);
    expect(await sendMorningPush(db, business, new Date("2026-12-14T02:50:00Z"), send)).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("goes once a day to each device, and a device that is gone is removed", async () => {
    await savePushSubscription(db, sub(1));
    await savePushSubscription(db, sub(2));
    await savePushSubscription(db, sub(1)); // the same browser again
    expect(await db.list("push_subscriptions")).toHaveLength(2);
    const send = vi.fn<Sender>(async (s) => (s.endpoint.endsWith("/2") ? 410 : 201));
    expect(await sendMorningPush(db, business, morning, send)).toBe(1);
    expect(await sendMorningPush(db, business, new Date(morning.getTime() + 60_000), send)).toBe(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect((await db.list("push_subscriptions")).map((s) => s.endpoint)).toEqual(["https://push.example.test/1"]);
    // The next morning it goes again.
    expect(await sendMorningPush(db, business, new Date(morning.getTime() + 86_400_000), send)).toBe(1);
  });

  it("names the top three and the rupees, worked out by code", async () => {
    const payload = (await morningPayload(db, business, morning))!;
    expect(payload.title).toMatch(/^\d money moves? today$/);
    expect(payload.body).toMatch(/^[^,]+, [^,]+, [^,.]+( and more)?\. About ₹[\d,]+ rides on them\.$/);
    expect(payload.url).toBe("/today");
  });

  it("only takes https endpoints with real keys", () => {
    expect(subscriptionSchema.safeParse({ endpoint: "http://push.example.test/1", keys: { p256dh: "k".repeat(40), auth: "a".repeat(16) } }).success).toBe(false);
    expect(subscriptionSchema.safeParse({ endpoint: "https://push.example.test/1", keys: { p256dh: "short", auth: "a".repeat(16) } }).success).toBe(false);
  });
});
