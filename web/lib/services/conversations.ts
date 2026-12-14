import { createHash } from "node:crypto";
import { z } from "zod";
import { withoutContacts } from "@/lib/chat-import/contacts";
import { readChatFile, type ChatFile } from "@/lib/chat-import/files";
import { parseExport, parsePasted, senders, type ChatLine, type DateOrder } from "@/lib/chat-import/parse";
import type { Db } from "@/lib/data/provider";
import type { Business, ChatChannel, ChatMessage, ChatPlan, ChatSaved, Lead } from "@/lib/data/types";
import { Refused } from "@/lib/errors";
import { phoneKey } from "@/lib/phone";
import { indiaDay } from "@/lib/time";
import { stopForReply } from "./followups";
import { findKnown, tryScoring } from "./leads";

const MAX_MESSAGES = 30_000;
/** Only the latest answers count towards engagement, which halves every two weeks. */
const MAX_REPLIES = 10;

export const importOptions = z.object({
  action: z.enum(["preview", "import"], "Choose preview or import"),
  /** The owner's name in these chats, once they have told us. */
  owner: z.string().trim().max(200).default(""),
  /** The order of day and month for files where both are possible. */
  orders: z.record(z.string(), z.enum(["dmy", "mdy"])).default({}),
  /** Puts the chat on this lead instead of finding one. */
  lead_id: z.uuid().nullable().default(null),
});
export type ImportOptions = z.output<typeof importOptions>;

type Ready = { file: string; title: string; phone: string | null; owner: string | null; lines: ChatLine[]; notes: string[] };
export type FilePreview =
  | { ok: true; file: string; title: string; messages: number; media: number; from: string; to: string; lead: { id: string; name: string } | null; notes: string[] }
  | { ok: false; file: string; message: string; names?: string[]; dates?: { dmy: string; mdy: string } };
export type FileResult = { ok: true; file: string; lead: { id: string; name: string }; added: number; new_lead: boolean; stopped: number } | { ok: false; file: string; message: string };

/** Names as they are compared: exports drop emoji and some marks from file names. */
const plain = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const isPhone = (name: string) => /^\+?[\d\s()-]{10,20}$/.test(name) && phoneKey(name) !== null;
const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");

/** Works out whose chat each file is. Anything that isn't certain goes back to the owner as a question. */
function understand(files: ChatFile[], options: ImportOptions, known: string[], now: Date): (Ready | Extract<FilePreview, { ok: false }>)[] {
  const read = files.map((f) => {
    const parsed = parseExport(f.text, { now, order: options.orders[f.file] as DateOrder | undefined });
    return { ...f, parsed, names: parsed.ok ? senders(parsed.lines).map((s) => s.name) : [] };
  });
  // Someone who writes in every one of several chats is the owner.
  const chats = read.filter((f) => f.names.length > 0);
  const everywhere = chats.length > 1 ? chats[0].names.filter((n) => chats.every((c) => c.names.includes(n))) : [];
  const mine = new Set([options.owner, ...known, ...(everywhere.length === 1 ? everywhere : [])].filter(Boolean).map(plain));
  return read.map(({ file, title, parsed, names, notes }) => {
    if (!parsed.ok) return { ok: false, file, message: parsed.message, ...(parsed.example && { dates: parsed.example }) };
    if (names.length > 2) return { ok: false, file, message: `This is a group chat with ${names.length} people. Import chats with one customer at a time.` };
    const named = title ? names.find((n) => plain(n) === plain(title)) : undefined;
    const owner = options.owner && names.includes(options.owner) ? options.owner
      : named ? names.find((n) => n !== named) ?? null
      : names.find((n) => mine.has(plain(n))) ?? null;
    const customer = names.find((n) => n !== owner) ?? null;
    // Two people and no sign of which one is the shop.
    if (!owner && !named && (names.length > 1 || !options.owner)) return { ok: false, file, names, message: "Which of these names is you?" };
    const called = title ?? customer;
    if (!called) return { ok: false, file, message: "Only your own messages are in this file, and its name doesn't say who the customer is." };
    const lines = parsed.lines.slice(-MAX_MESSAGES);
    const cut = parsed.lines.length - lines.length;
    return {
      file, owner, title: called, lines, phone: [called, customer].find((n) => n && isPhone(n)) ?? null,
      notes: [...notes, ...(cut ? [`Only the newest ${MAX_MESSAGES.toLocaleString("en-IN")} messages are imported. ${cut.toLocaleString("en-IN")} older ones were left out.`] : [])],
    };
  });
}

/** The lead a chat belongs to: an earlier chat with that name, then the phone number, then the exact name. */
async function whose(db: Db, chats: Ready[], leadId: string | null) {
  if (leadId) {
    const lead = await db.get("leads", leadId);
    if (!lead) throw new Refused("That lead no longer exists.");
    return () => ({ lead, note: null });
  }
  const titles = [...new Set(chats.map((c) => c.title))];
  const [earlier, byPhone, byName] = await Promise.all([
    db.list("conversations", { eq: { channel: "whatsapp" }, in: { title: titles }, order: { by: "created_at" } }),
    findKnown(db, chats.map((c) => ({ phone: c.phone, email: null, instagram: null }))),
    db.list("leads", { in: { name: titles } }),
  ]);
  const before = earlier.length ? await db.list("leads", { in: { id: earlier.map((c) => c.lead_id) } }) : [];
  return (chat: Ready): { lead: Lead | null; note: string | null } => {
    const talk = earlier.find((c) => c.title === chat.title);
    const known = before.find((l) => l.id === talk?.lead_id) ?? (chat.phone ? byPhone.find((l) => l.phone_key === phoneKey(chat.phone)) : undefined);
    if (known) return { lead: known, note: null };
    const same = byName.filter((l) => l.name === chat.title);
    return same.length > 1 ? { lead: null, note: `${same.length} leads are called ${chat.title}, so this becomes a new one. To add it to one of them, import it from that lead's page.` } : { lead: same[0] ?? null, note: null };
  };
}

type PlanFor = { channel: ChatChannel; title: string; lead_id: string | null; lead: ChatPlan["lead"]; file: ChatPlan["import"]; lines: ChatLine[]; isOwner: (sender: string) => boolean };

/** Turns the lines of one chat into rows. The same lines always get the same keys, so nothing is saved twice. */
export function planChat(business: Pick<Business, "keep_chat_text">, { channel, title, lead_id, lead, file, lines, isOwner }: PlanFor, now: Date): ChatPlan {
  const seen = new Map<string, number>();
  const within = new Map<string, number>();
  const messages = lines.map((line, i): ChatPlan["messages"][number] => {
    const direction = line.sender === null ? "system" : isOwner(line.sender) ? "out" : "in";
    const body = withoutContacts(line.text);
    const same = [direction, line.at ?? "pasted", body].join("\n");
    const nth = (seen.get(same) ?? 0) + 1;
    seen.set(same, nth);
    // Android writes only the minute. A millisecond each keeps messages of one minute in order.
    const step = line.at ? within.get(line.at) ?? 0 : 0;
    if (line.at) within.set(line.at, step + 1);
    return {
      direction, body, kind: line.kind, sender_label: line.sender === null || isPhone(line.sender) ? "" : line.sender.slice(0, 200),
      original: business.keep_chat_text && body !== line.text ? line.text : null,
      // Without times, only the order is known.
      sent_at: new Date(line.at ? Date.parse(line.at) + Math.min(step, 999) : now.getTime() - (lines.length - i)).toISOString(), time_known: line.at !== null,
      dedupe_key: sha1(`${same}\n${nth}`),
    };
  });
  const times = messages.map((m) => m.sent_at).sort();
  const timed = messages.filter((m) => m.time_known && m.kind !== "system").sort((a, b) => a.sent_at.localeCompare(b.sent_at));
  const firstOut = timed.find((m) => m.direction === "out")?.sent_at;
  // Their first message is an enquiry. What they write after the shop has answered is a reply.
  const days = new Map(timed.filter((m) => m.direction === "in" && firstOut && m.sent_at >= firstOut).map((m) => [indiaDay(new Date(m.sent_at)), m.sent_at]));
  return {
    channel, title: title.slice(0, 200), lead_id, lead, import: file, messages, first_at: times[0], last_at: times.at(-1)!,
    last_out_at: timed.findLast((m) => m.direction === "out")?.sent_at ?? null, replies: [...days.values()].slice(-MAX_REPLIES),
  };
}

/** Saves a planned chat, then stops follow-ups that the customer has already answered. */
async function save(db: Db, plan: ChatPlan): Promise<ChatSaved & { stopped: number }> {
  const saved = await db.importChat(plan);
  const spoken = plan.messages.filter((m) => m.kind !== "system");
  const wrote = spoken.findLast((m) => m.direction === "in" && m.time_known)?.sent_at
    // A pasted chat that ends with the customer is an answer, even without times.
    ?? (saved.added > 0 && spoken.at(-1)?.direction === "in" ? plan.last_at : null);
  return { ...saved, stopped: wrote ? await stopForReply(db, saved.lead_id, wrote) : 0 };
}

/** Names the owner has used in earlier imports. */
async function ownNames(db: Db, business: Business) {
  const sent = await db.list("messages", { eq: { direction: "out" }, order: { by: "created_at", ascending: false }, limit: 20 });
  return [...new Set([business.name, ...sent.map((m) => m.sender_label)])].filter((n) => n && n !== "You");
}

/** Reads chat files and says what would happen, or does it. Each chat is saved whole or not at all. */
export async function importChats(db: Db, business: Business, uploads: { name: string; bytes: Uint8Array }[], options: ImportOptions, now = new Date()) {
  const bad: Extract<FilePreview, { ok: false }>[] = [];
  const files: ChatFile[] = [];
  for (const { name, bytes } of uploads) {
    const read = readChatFile(name, bytes);
    if (Array.isArray(read)) files.push(...read);
    else bad.push({ ok: false, ...read });
  }
  if (options.lead_id && files.length > 1) throw new Refused("Choose one chat for this lead.");
  const chats = understand(files, options, await ownNames(db, business), now);
  const ready = chats.filter((c): c is Ready => !("ok" in c));
  const match = await whose(db, ready, options.lead_id);
  const previews: FilePreview[] = chats.map((chat) => {
    if ("ok" in chat) return chat;
    const { lead, note } = match(chat);
    const times = chat.lines.map((l) => l.at!).sort();
    return {
      ok: true, file: chat.file, title: chat.title, messages: chat.lines.filter((l) => l.kind === "text").length, media: chat.lines.filter((l) => l.kind === "media").length,
      from: times[0], to: times.at(-1)!, lead: lead && { id: lead.id, name: lead.name }, notes: note ? [...chat.notes, note] : chat.notes,
    };
  });
  if (options.action === "preview") return { files: [...previews, ...bad], results: [] as FileResult[], scored: true };

  const results: FileResult[] = [];
  for (const chat of ready) {
    const { lead } = match(chat);
    try {
      const { lead_id, added, new_lead, stopped } = await save(db, planChat(business, {
        channel: "whatsapp", title: chat.title, lead_id: lead?.id ?? null, lines: chat.lines,
        lead: { name: chat.title.slice(0, 160), phone: chat.phone },
        file: { id: crypto.randomUUID(), file_name: chat.file.slice(0, 300), errors: chat.notes },
        isOwner: (sender) => sender === chat.owner,
      }, now));
      results.push({ ok: true, file: chat.file, lead: { id: lead_id, name: lead?.name ?? chat.title }, added, new_lead, stopped });
    } catch (error) {
      console.error("Saving an imported chat failed", error);
      results.push({ ok: false, file: chat.file, message: "We couldn't save this chat. Nothing from it was added, so you can import it again." });
    }
  }
  const added = results.flatMap((r) => (r.ok && r.new_lead ? [r.lead.id] : []));
  const scored = added.length === 0 || await tryScoring(db, await db.list("leads", { in: { id: added } }));
  return { files: previews.filter((p) => !p.ok).concat(bad), results, scored };
}

export const pasteSchema = z.object({
  text: z.string().trim().min(1, "Paste the conversation first").max(50_000, "Paste a shorter part of the chat, up to 50,000 characters"),
  channel: z.enum(["whatsapp", "instagram"]).default("whatsapp"),
  /** The customer's name in the pasted text, when it isn't the lead's name. */
  customer: z.string().trim().max(200).default(""),
});

/** Saves pasted text as part of a lead's conversation. */
export async function savePasted(db: Db, business: Business, leadId: string, { text, channel, customer }: z.output<typeof pasteSchema>, now = new Date()) {
  const lead = await db.get("leads", leadId);
  if (!lead) return null;
  const [[talk], known] = await Promise.all([db.list("conversations", { eq: { lead_id: leadId, channel }, limit: 1 }), ownNames(db, business)]);
  const lines = parsePasted(text, customer || lead.name, now);
  const names = senders(lines).map((s) => s.name);
  if (names.length > 2) throw new Refused(`This text has ${names.length} people in it. Paste a chat with one customer.`);
  const them = [customer, talk?.title, lead.name].filter((n): n is string => Boolean(n)).map(plain);
  const mine = new Set(["you", "me", ...known.map(plain)]);
  // The customer by name, then the shop by name. With neither, whoever speaks first is the customer.
  const inThere = names.find((n) => them.includes(plain(n))) ?? names.find((n) => !mine.has(plain(n)) && names.some((o) => mine.has(plain(o))))
    ?? lines.find((l) => l.sender && !mine.has(plain(l.sender)))?.sender ?? null;
  const { added, stopped } = await save(db, planChat(business, {
    channel, lines, lead_id: leadId, lead: { name: lead.name, phone: lead.phone }, file: null, title: talk?.title ?? (inThere && !isPhone(inThere) ? inThere : lead.name),
    isOwner: (sender) => sender !== inThere,
  }, now));
  return { added, stopped };
}

export const listImports = (db: Db) => db.list("chat_imports", { order: { by: "created_at", ascending: false }, limit: 50 });

export type LeadChat = { channel: ChatChannel; title: string; imported: string | null; messages: Pick<ChatMessage, "id" | "direction" | "kind" | "sent_at" | "time_known" | "body">[]; older: number };
const SHOWN = 1000;

/** A lead's chats, oldest message first, with the newest thousand messages of each. */
export async function leadChats(db: Db, leadId: string): Promise<LeadChat[]> {
  const talks = await db.list("conversations", { eq: { lead_id: leadId }, order: { by: "last_at", ascending: false } });
  return Promise.all(talks.map(async (talk) => {
    const rows = await db.list("messages", { eq: { conversation_id: talk.id }, order: { by: "sent_at", ascending: false }, limit: SHOWN + 1 });
    const files = rows.filter((m) => m.import_id).map((m) => m.created_at).sort();
    return {
      channel: talk.channel, title: talk.title, imported: files.at(-1) ?? null, older: Math.max(0, rows.length - SHOWN),
      messages: rows.slice(0, SHOWN).reverse().map(({ id, direction, kind, sent_at, time_known, body, original }) => ({ id, direction, kind, sent_at, time_known, body: original ?? body })),
    };
  }));
}
