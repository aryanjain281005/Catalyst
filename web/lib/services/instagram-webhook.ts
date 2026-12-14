import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** Off unless switched on and both secrets are set. docs/INSTAGRAM.md says what is still missing. */
export function webhookSettings() {
  const { INSTAGRAM_WEBHOOK, INSTAGRAM_VERIFY_TOKEN: token, INSTAGRAM_APP_SECRET: secret } = process.env;
  return INSTAGRAM_WEBHOOK === "true" && token && secret ? { token, secret } : null;
}

const same = (given: string, expected: string) => {
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Meta asks once, when the address is added, and wants its own challenge back. */
export const challengeFor = (params: URLSearchParams, token: string) =>
  params.get("hub.mode") === "subscribe" && same(params.get("hub.verify_token") ?? "", token) ? params.get("hub.challenge") : null;

/** Meta signs the exact bytes it sends with the app secret. */
export const isFromMeta = (body: string, signature: string | null, secret: string) =>
  same(signature ?? "", `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`);

const payload = z.object({
  object: z.literal("instagram"),
  entry: z.array(z.object({
    id: z.string(),
    messaging: z.array(z.object({
      sender: z.object({ id: z.string() }), timestamp: z.number(),
      message: z.object({ mid: z.string(), text: z.string().optional(), is_echo: z.boolean().optional() }).optional(),
    })).default([]),
  })),
});
export type DirectMessage = { account: string; sender: string; id: string; text: string; sent_at: string };

/** The texts customers sent. Leaves out reactions, pictures and the shop's own replies. Null when it isn't from Instagram. */
export function readMessages(body: unknown): DirectMessage[] | null {
  const read = payload.safeParse(body);
  if (!read.success) return null;
  return read.data.entry.flatMap((e) => e.messaging.flatMap(({ sender, timestamp, message }) =>
    message?.text && !message.is_echo ? [{ account: e.id, sender: sender.id, id: message.mid, text: message.text, sent_at: new Date(timestamp).toISOString() }] : []));
}
