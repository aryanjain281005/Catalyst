import { DAY_MS } from "@/lib/time";

/** Reads the text file WhatsApp makes with "Export chat". Pure: the same text always gives the same result. */

export type ChatLine = {
  /** When it was sent, or null in pasted text that has no times. */
  at: string | null;
  /** Null for lines WhatsApp wrote itself. */
  sender: string | null;
  text: string;
  kind: "text" | "media" | "system";
};
export type DateOrder = "dmy" | "mdy";
export type ParsedChat = { ok: true; lines: ChatLine[]; order: DateOrder | null };
export type ParseProblem = {
  ok: false;
  /** "dates" means the owner can fix it by choosing the order of day and month. */
  why: "empty" | "format" | "dates";
  message: string;
  /** For "dates": a date from the file, read both ways. */
  example?: { dmy: string; mdy: string };
};

export const EXPECTED = 'Lines should look like "12/03/26, 9:41 pm - Riya: Hello" or "[12/03/26, 9:41:12 PM] Riya: Hello".';

/** Invisible marks WhatsApp puts around names, and the narrow space before "pm". */
const clean = (text: string) => text.replace(/[‎‏‪-‮⁦-⁩﻿]/g, "").replace(/[   ]/g, " ");

const HEAD = /^(\[)?(\d{1,4})([/.-])(\d{1,2})(?:\3(\d{1,4}))?,?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(am|pm|a\.\s?m\.|p\.\s?m\.|पूर्वाह्न|अपराह्न)?(?:\]|\s+[-–])\s+(.*)$/i;
const EVENING = /^(p|अपराह्न)/i;

const MEDIA = /^<(?:media omitted|attached: .+|मीडिया .+|.+ omitted)>$|^(?:image|video|audio|sticker|gif|document|contact card|voice message|video note) omitted$|^.{1,200}\((?:file attached|फ़ाइल संलग्न)\)$|^(?:.{1,200} )?document omitted$/i;
const SYSTEM = /messages and calls are end-to-end encrypted|^(?:this message was deleted|you deleted this message|यह मैसेज (?:डिलीट|मिटा)|आपने यह मैसेज)|^(?:missed (?:voice|video|group) call|(?:voice|video) call(?:,| \.|$))|security code .*changed|^waiting for this message|disappearing messages|is a contact\.?$|^you (?:blocked|unblocked) this contact|this business (?:uses|works|is now)|^null$/i;
const EDITED = /\s*<this message was edited>\s*$/i;

type Head = { a: number; b: number; c: number | null; hour: number; minute: number; second: number; rest: string; row: number; text: string };

function readHead(line: string, row: number): Head | null {
  const m = HEAD.exec(line);
  if (!m) return null;
  let hour = Number(m[6]);
  if (m[9]) hour = (hour % 12) + (EVENING.test(m[9]) ? 12 : 0);
  if (hour > 23 || Number(m[7]) > 59) return null;
  return { a: Number(m[2]), b: Number(m[4]), c: m[5] === undefined ? null : Number(m[5]), hour, minute: Number(m[7]), second: Number(m[8] ?? 0), rest: m[10], row, text: line };
}

/** The instant in India, or null when there is no such day. */
function instant({ a, b, c, hour, minute, second }: Head, order: DateOrder, now: Date): number | null {
  const at = (year: number) => {
    const [y, m, d] = a > 31 ? [a, b, c ?? 0] : order === "dmy" ? [year, b, a] : [year, a, b];
    const date = new Date(Date.UTC(y, m - 1, d, hour, minute, second));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.getTime() - 5.5 * 3_600_000 : null;
  };
  if (c !== null) return at(c < 100 ? 2000 + c : c);
  // Copied messages leave out the year. It is the latest one that isn't in the future.
  const year = new Date(now.getTime() + 5.5 * 3_600_000).getUTCFullYear();
  const guess = at(year);
  return guess !== null && guess > now.getTime() + DAY_MS ? at(year - 1) : guess;
}

const LONG = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/** Tries both orders on the whole file. Exports run forward in time and never into the future, which usually leaves one. */
function chooseOrder(heads: Head[], now: Date): DateOrder | ParseProblem {
  const tries = (["dmy", "mdy"] as const).map((order) => {
    const times = heads.map((h) => instant(h, order, now));
    const wrong = times.findIndex((t) => t === null || t > now.getTime() + DAY_MS);
    let back = 0;
    for (let i = 1; i < times.length; i++) if ((times[i] ?? 0) < (times[i - 1] ?? 0) - DAY_MS) back++;
    return { order, wrong, back, times };
  });
  const [dmy, mdy] = tries;
  const fine = tries.filter((t) => t.wrong < 0);
  if (fine.length === 1) return fine[0].order;
  if (fine.length === 2) {
    if (dmy.back !== mdy.back) return dmy.back < mdy.back ? "dmy" : "mdy";
    if (dmy.times.every((t, i) => t === mdy.times[i])) return "dmy";
    const i = dmy.times.findIndex((t, j) => t !== mdy.times[j]);
    const example = { dmy: LONG.format(dmy.times[i]!), mdy: LONG.format(mdy.times[i]!) };
    return { ok: false, why: "dates", example, message: `The dates can be read two ways: ${example.dmy} or ${example.mdy}. Choose the right one.` };
  }
  const first = heads[Math.max(dmy.wrong, mdy.wrong)];
  return { ok: false, why: "dates", message: `The dates in this file don't follow one order. Line ${first.row} says "${first.text.slice(0, 60)}". Choose the order, or export the chat again.` };
}

function toLine(head: Head, more: string[], at: string): ChatLine {
  const cut = head.rest.indexOf(": ");
  const bare = cut < 0 && /^[^:]{1,100}:$/.test(head.rest) ? head.rest.length - 1 : cut;
  const alone = (bare < 0 ? head.rest : head.rest.slice(bare + 1)).trim();
  // Some lines WhatsApp wrote itself carry the contact's name, so look at the words too.
  const sender = bare < 0 || SYSTEM.test(head.rest.slice(0, bare)) ? null : head.rest.slice(0, bare).replace(/^~\s*/, "").trim();
  const text = [alone, ...more].join("\n").replace(EDITED, "").trim();
  const kind = sender === null || SYSTEM.test(text) ? "system" : MEDIA.test(text.split("\n")[0]) ? "media" : "text";
  return { at, sender: /end-to-end encrypted/i.test(text) ? null : sender, text, kind };
}

export function parseExport(raw: string, { now = new Date(), order: chosen }: { now?: Date; order?: DateOrder } = {}): ParsedChat | ParseProblem {
  const rows = clean(raw).split(/\r\n|\r|\n/);
  const groups: { head: Head; more: string[] }[] = [];
  for (const [i, row] of rows.entries()) {
    const head = readHead(row, i + 1);
    if (head) groups.push({ head, more: [] });
    else if (groups.length) groups.at(-1)!.more.push(row);
    else if (row.trim()) return { ok: false, why: "format", message: `Line ${i + 1} isn't from a WhatsApp export: "${row.trim().slice(0, 60)}". ${EXPECTED}` };
  }
  if (groups.length === 0) return { ok: false, why: "empty", message: "This file has no messages in it." };
  const heads = groups.map((g) => g.head);
  const order = chosen ?? chooseOrder(heads, now);
  if (typeof order !== "string") return order;
  const lines: ChatLine[] = [];
  for (const { head, more } of groups) {
    const time = instant(head, order, now);
    if (time === null || time > now.getTime() + DAY_MS) return { ok: false, why: "dates", message: `Line ${head.row} has a date that can't be right: "${head.text.slice(0, 60)}". Try the other order of day and month.` };
    const line = toLine(head, more, new Date(time).toISOString());
    if (line.text) lines.push(line);
  }
  if (!lines.some((l) => l.kind !== "system")) return { ok: false, why: "empty", message: "This chat has no messages in it, only notices from WhatsApp." };
  return { ok: true, lines, order };
}

/** Who wrote how much, most first. */
export const senders = (lines: ChatLine[]) => {
  const count = new Map<string, number>();
  for (const l of lines) if (l.sender) count.set(l.sender, (count.get(l.sender) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).map(([name, messages]) => ({ name, messages }));
};

const APP_LINE = /^(?:seen(?: .*)?|active (?:now|.* ago|today|yesterday)|delivered|sent(?: .* ago)?|typing.*|liked a message|reacted .*|replied to (?:you|your story).*|you replied to .*|(?:mon|tues|wednes|thurs|fri|satur|sun)day(?: .*)?|today(?: .*)?|yesterday(?: .*)?|\d{1,2}:\d{2}(?: ?[ap]m)?)$/i;

/**
 * Text the owner copied from a chat. It may carry WhatsApp's times, only names
 * ("Riya: Hello"), or Instagram's "You sent" lines. Anything else belongs to the customer.
 */
export function parsePasted(raw: string, customer: string, now = new Date()): ChatLine[] {
  const text = clean(raw).trim();
  const timed = parseExport(text, { now });
  if (timed.ok) return timed.lines;
  if (timed.why === "dates") {
    const indian = parseExport(text, { now, order: "dmy" });
    if (indian.ok) return indian.lines;
  }
  const rows = text.split(/\r\n|\r|\n/).map((r) => r.trim()).filter(Boolean);
  const named = /^([^:\n]{1,60}):\s+(.+)$/;
  const often = new Map<string, number>();
  for (const r of rows) { const n = named.exec(r)?.[1]; if (n) often.set(n, (often.get(n) ?? 0) + 1); }
  const speaks = (name: string) => often.get(name)! > 1 || /^(?:you|me)$/i.test(name) || name.toLowerCase() === customer.toLowerCase();
  const lines: ChatLine[] = [];
  let who = customer;
  let open = false;
  for (const row of rows) {
    const m = named.exec(row);
    if (m && speaks(m[1])) {
      who = m[1];
      open = true;
      lines.push({ at: null, sender: who, text: m[2], kind: "text" });
    } else if (/^you sent$/i.test(row)) [who, open] = ["You", false];
    else if (/^@[\w.]+$/.test(row) || APP_LINE.test(row)) [who, open] = [customer, false];
    // A row without a name continues the last one when names are written on every message.
    else if (open && often.size > 0) lines.at(-1)!.text += `\n${row}`;
    else {
      lines.push({ at: null, sender: who, text: row, kind: "text" });
      if (who === "You") who = customer;
    }
  }
  return lines;
}
