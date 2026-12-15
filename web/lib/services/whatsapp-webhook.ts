/**
 * Messages sent to a shop's WhatsApp number, as Meta's Cloud API webhook delivers them.
 * Customers' messages come in as "messages"; what the owner sends from the WhatsApp Business app
 * comes in as "smb_message_echoes" (coexistence). Nothing is ever sent from here.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { withoutContacts } from "@/lib/chat-import/contacts";
import type { Db } from "@/lib/data/provider";
import type { Business, ChatPlan } from "@/lib/data/types";
import { indiaDay } from "@/lib/time";
import { stopForReply } from "./followups";
import { findKnown, tryScoring } from "./leads";

export { challengeFor, isFromMeta } from "@/lib/meta-webhook";

/** Off unless switched on and both secrets are set. docs/WHATSAPP.md says how to get them. */
export function whatsappSettings() {
  const { WHATSAPP_WEBHOOK, WHATSAPP_VERIFY_TOKEN: token, WHATSAPP_APP_SECRET: secret } = process.env;
  return WHATSAPP_WEBHOOK === "true" && token && secret ? { token, secret } : null;
}

const text = z.object({ body: z.string() }).optional();
// Meta's examples send the time as a string of seconds, and its reference table says a number.
const seconds = z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative()]).transform(Number);
const message = z.object({ from: z.string(), id: z.string(), timestamp: seconds, type: z.string(), text, to: z.string().optional() });
const payload = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.object({
    changes: z.array(z.object({
      field: z.string(),
      value: z.object({
        metadata: z.object({ phone_number_id: z.string() }).optional(),
        contacts: z.array(z.object({ wa_id: z.string(), profile: z.object({ name: z.string() }).optional() })).default([]),
        messages: z.array(message).default([]),
        message_echoes: z.array(message).default([]),
      }).loose(),
    })),
  })),
});

export type WhatsAppEvent = { number_id: string; customer: string; name: string | null; id: string; direction: "in" | "out"; kind: "text" | "media"; body: string; sent_at: string };

/** Media the export would also leave out, so a synced chat reads like an imported one. */
const MEDIA: Record<string, string> = { image: "image omitted", video: "video omitted", audio: "audio omitted", sticker: "sticker omitted", document: "document omitted", contacts: "contact card omitted" };

/** Messages and the owner's replies, oldest first. Delivery receipts, reactions and system notices are left out. Null when it isn't a WhatsApp webhook. */
export function readWhatsApp(body: unknown): WhatsAppEvent[] | null {
  const read = payload.safeParse(body);
  if (!read.success) return null;
  const events = read.data.entry.flatMap((e) => e.changes.flatMap(({ field, value }) => {
    const number_id = value.metadata?.phone_number_id;
    if (!number_id) return [];
    const names = new Map(value.contacts.map((c) => [c.wa_id, c.profile?.name?.trim() || null]));
    const list = field === "messages" ? value.messages.map((m) => ({ m, direction: "in" as const, customer: m.from }))
      : field === "smb_message_echoes" ? value.message_echoes.flatMap((m) => (m.to ? [{ m, direction: "out" as const, customer: m.to }] : []))
      : [];
    return list.flatMap(({ m, direction, customer }): WhatsAppEvent[] => {
      const body = m.type === "text" ? m.text?.body.trim() : MEDIA[m.type];
      if (!body) return [];
      return [{ number_id, customer: customer.replace(/\D/g, ""), name: names.get(customer) ?? null, id: m.id, direction, kind: m.type === "text" ? "text" : "media", body, sent_at: new Date(m.timestamp * 1000).toISOString() }];
    });
  }));
  return events.sort((a, b) => a.sent_at.localeCompare(b.sent_at));
}

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");
const phoneOf = (customer: string) => `+${customer}`;

/**
 * Saves one shop's messages, one chat per customer, through the same path as an imported chat:
 * Meta's message id is the key, so a delivery Meta repeats is saved once. New chats wait for the
 * chat reader, and a customer's answer stops their planned follow-ups.
 */
export async function saveWhatsApp(db: Db, business: Pick<Business, "keep_chat_text">, events: WhatsAppEvent[]) {
  let added = 0, leads = 0, stopped = 0;
  const lead_ids: string[] = [];
  for (const [customer, mine] of Map.groupBy(events, (e) => e.customer)) {
    const phone = phoneOf(customer);
    const [known] = await findKnown(db, [{ phone, email: null, instagram: null }]);
    const [talk] = known ? await db.list("conversations", { eq: { lead_id: known.id, channel: "whatsapp" }, limit: 1 }) : [];
    const before = talk ? (await db.list("messages", { eq: { conversation_id: talk.id, direction: "out" }, order: { by: "sent_at", ascending: false }, limit: 1 }))[0]?.sent_at : undefined;
    const name = mine.find((e) => e.name)?.name ?? null;
    const outs = mine.filter((e) => e.direction === "out").map((e) => e.sent_at);
    const lastOut = outs.at(-1) ?? null;
    // An answer is a customer's message after the shop has written, here or earlier.
    const firstOut = [before ?? known?.last_contacted_at ?? undefined, outs[0]].filter(Boolean).sort()[0];
    const days = new Map(mine.filter((e) => e.direction === "in" && firstOut && e.sent_at > firstOut).map((e) => [indiaDay(new Date(e.sent_at)), e.sent_at]));
    const plan: ChatPlan = {
      channel: "whatsapp", title: talk?.title ?? (name ?? phone).slice(0, 200), lead_id: known?.id ?? null, origin: "whatsapp",
      lead: { name: (name ?? phone).slice(0, 200), phone }, import: null,
      first_at: mine[0].sent_at, last_at: mine.at(-1)!.sent_at, last_out_at: lastOut, replies: [...days.values()],
      messages: mine.map((e) => {
        const body = withoutContacts(e.body);
        return {
          direction: e.direction, sender_label: e.direction === "in" ? (name ?? "").slice(0, 200) : "", body, kind: e.kind,
          original: business.keep_chat_text && body !== e.body ? e.body : null, sent_at: e.sent_at, time_known: true, dedupe_key: sha1(`whatsapp:${e.id}`),
        };
      }),
    };
    const saved = await db.importChat(plan);
    added += saved.added;
    lead_ids.push(saved.lead_id);
    if (saved.new_lead) {
      leads += 1;
      // Scored like any new lead. If scoring is down, the lead is still saved and scored later.
      await tryScoring(db, [(await db.get("leads", saved.lead_id))!]);
    }
    const wrote = mine.findLast((e) => e.direction === "in")?.sent_at;
    if (saved.added > 0 && wrote) stopped += await stopForReply(db, saved.lead_id, wrote);
  }
  return { added, leads, stopped, lead_ids };
}

/** Where each message belongs: the shop whose number it was sent to. */
export type ShopFinder = (numberId: string) => Promise<{ db: Db; business: Pick<Business, "keep_chat_text"> } | null>;

export async function handleWhatsApp(body: unknown, find: ShopFinder) {
  const events = readWhatsApp(body);
  if (!events) return null;
  const result = { read: events.length, added: 0, leads: 0, stopped: 0, unknown_numbers: 0, lead_ids: [] as string[] };
  for (const [number, mine] of Map.groupBy(events, (e) => e.number_id)) {
    const shop = await find(number);
    if (!shop) { result.unknown_numbers += 1; continue; }
    const saved = await saveWhatsApp(shop.db, shop.business, mine);
    result.added += saved.added; result.leads += saved.leads; result.stopped += saved.stopped; result.lead_ids.push(...saved.lead_ids);
  }
  return result;
}

/** The number in the recorded sample. Only the keyless demo answers to it. */
export const SAMPLE_NUMBER_ID = "100000000000001";
