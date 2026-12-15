/**
 * The morning reminder on the owner's own devices, by web push. Off until the
 * three VAPID settings are present. Only the owner gets these; customers never do.
 */
import webpush from "web-push";
import { z } from "zod";
import type { Db } from "@/lib/data/provider";
import type { Business, PushSubscriptionRow } from "@/lib/data/types";
import { indiaDay, indiaTime } from "@/lib/time";
import { money } from "@/lib/format";
import { todayList } from "@/lib/services/actions";

export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || null;
export const pushReady = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);

export const subscriptionSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(10).max(100) }),
});

/** Saves a device. The same browser asking twice keeps one row. */
export async function savePushSubscription(db: Db, input: z.infer<typeof subscriptionSchema>) {
  const [had] = await db.list("push_subscriptions", { eq: { endpoint: input.endpoint } });
  if (had) return db.update("push_subscriptions", had.id, { p256dh: input.keys.p256dh, auth: input.keys.auth });
  const [row] = await db.insert("push_subscriptions", [{ endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth }]);
  return row;
}

export async function removePushSubscription(db: Db, endpoint: string) {
  for (const row of await db.list("push_subscriptions", { eq: { endpoint } })) await db.remove("push_subscriptions", row.id);
  return { ok: true };
}

export type Payload = { title: string; body: string; url: string };
/** Sends one notification. Gives back the push service's status code. */
export type Sender = (sub: PushSubscriptionRow, payload: Payload) => Promise<number>;

export const webPushSender: Sender = async (sub, payload) => {
  const { statusCode } = await webpush.sendNotification(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload),
    { vapidDetails: { subject: process.env.VAPID_SUBJECT!, publicKey: process.env.VAPID_PUBLIC_KEY!, privateKey: process.env.VAPID_PRIVATE_KEY! }, TTL: 6 * 3600, urgency: "normal" },
  ).catch((error: { statusCode?: number }) => { if (error.statusCode) return { statusCode: error.statusCode }; throw error; });
  return statusCode;
};

/** The reminder goes out once a day, from 8:30 in India. */
export const MORNING = { hour: 8, minute: 30 };

/** What the morning reminder says: how many cards, and the top three by name. Counted by code. */
export async function morningPayload(db: Db, business: Business, now: Date): Promise<Payload | null> {
  const { top } = await todayList(db, business, now);
  if (top.length === 0) return null;
  const rupees = top.reduce((s, c) => s + (c.expected_inr ?? 0), 0);
  const names = top.slice(0, 3).map((c) => c.lead.name.split(" ")[0]);
  return {
    title: `${top.length} money ${top.length === 1 ? "move" : "moves"} today`,
    body: `${names.join(", ")}${top.length > 3 ? " and more" : ""}. About ${money(rupees)} rides on them.`,
    url: "/today",
  };
}

/** Sends today's reminder to devices that haven't had it yet. Devices the push service says are gone are removed. */
export async function sendMorningPush(db: Db, business: Business, now = new Date(), send: Sender | null = pushReady() ? webPushSender : null) {
  if (!send || now < indiaTime(now, 0, MORNING.hour, MORNING.minute)) return 0;
  const today = indiaDay(now);
  const due = (await db.list("push_subscriptions")).filter((s) => s.last_sent_on !== today);
  if (due.length === 0) return 0;
  const payload = await morningPayload(db, business, now);
  let sent = 0;
  for (const sub of due) {
    // Marked first, so a slow or failing send is never repeated within the day.
    await db.update("push_subscriptions", sub.id, { last_sent_on: today });
    if (!payload) continue;
    const status = await send(sub, payload).catch(() => 0);
    if (status === 404 || status === 410) await db.remove("push_subscriptions", sub.id);
    else if (status >= 200 && status < 300) sent++;
  }
  return sent;
}
