import { describe, expect, it } from "vitest";
import { parseExport, parsePasted, senders, type ChatLine } from "@/lib/chat-import/parse";
import { CHAT_EXAMPLE, INSTAGRAM_CHAT_EXAMPLE } from "@/lib/llm/examples";

const now = new Date("2026-12-14T06:30:00Z");
const read = (text: string, order?: "dmy" | "mdy") => {
  const chat = parseExport(text, { now, order });
  if (!chat.ok) throw new Error(`${chat.why}: ${chat.message}`);
  return chat;
};
const fails = (text: string, order?: "dmy" | "mdy") => {
  const chat = parseExport(text, { now, order });
  if (chat.ok) throw new Error("It was read");
  return chat;
};
const first = (text: string) => read(text).lines[0];
const line = (at: string | null, sender: string | null, text: string, kind: ChatLine["kind"] = "text") => ({ at, sender, text, kind });

describe("WhatsApp exports", () => {
  it.each([
    ["Android, 12 hours", "13/11/26, 9:41 pm - Riya: Hi", "2026-11-13T16:11:00.000Z"],
    ["Android, a narrow space before pm", "13/11/26, 9:41 pm - Riya: Hi", "2026-11-13T16:11:00.000Z"],
    ["Android, 24 hours and a full year", "13/11/2026, 21:41 - Riya: Hi", "2026-11-13T16:11:00.000Z"],
    ["Android, American order", "11/13/26, 9:41 PM - Riya: Hi", "2026-11-13T16:11:00.000Z"],
    ["dots and p.m.", "13.11.26, 9:41 p.m. - Riya: Hi", "2026-11-13T16:11:00.000Z"],
    ["iOS, with seconds", "[13/11/26, 9:41:12 PM] Riya: Hi", "2026-11-13T16:11:12.000Z"],
    ["iOS, hidden marks", "‎[13/11/26, 9:41:12 PM] ‎~ Riya: Hi", "2026-11-13T16:11:12.000Z"],
    ["iOS, 24 hours", "[13.11.26, 21:41:12] Riya: Hi", "2026-11-13T16:11:12.000Z"],
    ["year first", "2026-11-13, 21:41 - Riya: Hi", "2026-11-13T16:11:00.000Z"],
    ["Hindi am and pm", "13/11/26, 9:41 अपराह्न - Riya: Hi", "2026-11-13T16:11:00.000Z"],
    ["midnight", "13/11/26, 12:05 am - Riya: Hi", "2026-11-12T18:35:00.000Z"],
    ["noon", "13/11/26, 12:05 pm - Riya: Hi", "2026-11-13T06:35:00.000Z"],
  ])("are read from %s", (_, text, at) => expect(first(text)).toEqual(line(at, "Riya", "Hi")));

  it("keep Hindi, emoji, blank lines and long messages whole", () => {
    const { lines } = read("﻿13/11/26, 9:41 pm - रिया शर्मा: भैया 40 पोस्टर चाहिए 🙏\r\n\r\nसाइज़: A3\r\n20 तारीख तक\r\n13/11/26, 9:42 pm - IMPOSTER: ठीक है 👍🏽");
    expect(lines.map((l) => [l.sender, l.text])).toEqual([["रिया शर्मा", "भैया 40 पोस्टर चाहिए 🙏\n\nसाइज़: A3\n20 तारीख तक"], ["IMPOSTER", "ठीक है 👍🏽"]]);
  });

  it("keep colons, links and amounts inside the message", () =>
    expect(first("13/11/26, 9:41 pm - Riya: Note: see https://a.in/x: ₹1,299 - ok?").text).toBe("Note: see https://a.in/x: ₹1,299 - ok?"));

  it("tell notices and files apart from what people wrote", () => {
    const { lines } = read([
      "13/11/26, 9:40 pm - Messages and calls are end-to-end encrypted. Only people in this chat can read them.",
      "13/11/26, 9:41 pm - Riya: <Media omitted>",
      "13/11/26, 9:42 pm - Riya: IMG-20261113-WA0001.jpg (file attached)",
      "13/11/26, 9:43 pm - Riya: This message was deleted",
      "13/11/26, 9:44 pm - You deleted this message",
      "13/11/26, 9:45 pm - Riya: Missed voice call",
      "13/11/26, 9:46 pm - Riya: My video call: was it ok? <This message was edited>",
      "13/11/26, 9:47 pm - Riya: ",
    ].join("\n"));
    expect(lines.map((l) => [l.sender, l.kind])).toEqual([[null, "system"], ["Riya", "media"], ["Riya", "media"], ["Riya", "system"], [null, "system"], ["Riya", "system"], ["Riya", "text"]]);
    expect(lines.at(-1)!.text).toBe("My video call: was it ok?");
    const ios = read("[13/11/26, 9:40:00 PM] Riya: ‎Messages and calls are end-to-end encrypted.\n[13/11/26, 9:41:00 PM] Riya: ‎image omitted\n[13/11/26, 9:42:00 PM] Riya: ‎<attached: 0001-PHOTO.jpg>");
    expect(ios.lines.map((l) => [l.sender, l.kind])).toEqual([[null, "system"], ["Riya", "media"], ["Riya", "media"]]);
  });

  it("count who wrote most", () =>
    expect(senders(read("13/11/26, 9:41 pm - Riya: a\n13/11/26, 9:42 pm - Me: b\n13/11/26, 9:43 pm - Me: c").lines)).toEqual([{ name: "Me", messages: 2 }, { name: "Riya", messages: 1 }]));
});

describe("the order of day and month", () => {
  it("is settled by any date in the file that fits only one way", () => {
    expect(read("03/04/26, 9:41 pm - R: a\n25/04/26, 9:41 pm - R: b")).toMatchObject({ order: "dmy", lines: [{ at: "2026-04-03T16:11:00.000Z" }, {}] });
    expect(read("03/04/26, 9:41 pm - R: a\n03/25/26, 9:41 pm - R: b")).toMatchObject({ order: "mdy", lines: [{ at: "2026-03-04T16:11:00.000Z" }, {}] });
  });
  it("is settled by time running forward", () => {
    expect(read("05/01/26, 9:00 am - R: a\n06/01/26, 9:00 am - R: b\n01/02/26, 9:00 am - R: c").order).toBe("dmy");
    expect(read("01/05/26, 9:00 am - R: a\n01/06/26, 9:00 am - R: b\n02/01/26, 9:00 am - R: c").order).toBe("mdy");
  });
  it("is settled when one way would be in the future", () =>
    expect(parseExport("05/08/26, 9:41 pm - R: a", { now: new Date("2026-06-01T06:30:00Z") })).toMatchObject({ order: "mdy", lines: [{ at: "2026-05-08T16:11:00.000Z" }] }));
  it("doesn't matter when both ways are the same day", () => expect(read("05/05/26, 9:41 pm - R: a").order).toBe("dmy"));
  it("is asked when both ways work, and follows the answer", () => {
    const text = "03/04/26, 9:41 pm - R: a";
    expect(fails(text)).toMatchObject({ why: "dates", example: { dmy: "3 April 2026", mdy: "4 March 2026" } });
    expect(read(text, "mdy").lines[0].at).toBe("2026-03-04T16:11:00.000Z");
  });
  it("is asked when the file mixes both, and says which line is wrong", () => {
    const text = "25/04/26, 9:41 pm - R: a\n04/26/26, 9:41 pm - R: b";
    expect(fails(text)).toMatchObject({ why: "dates" });
    expect(fails(text).message).toContain("Line 2");
    expect(fails(text, "dmy").message).toMatch(/Line 2 has a date/);
  });
});

describe("files we can't read", () => {
  it.each([["", "empty"], ["\n \n", "empty"], ["13/11/26, 9:40 pm - Messages and calls are end-to-end encrypted.", "empty"], ["Dear diary\nHello", "format"], ["name,phone\nRiya,98", "format"]])("%j is %s", (text, why) =>
    expect(fails(text).why).toBe(why));
  it("say which line failed and what we expected", () => expect(fails("\nDear diary").message).toMatch(/Line 2 .*Dear diary.*12\/03\/26, 9:41 pm - Riya/));
});

it("reads 20,000 lines in under 2 seconds", () => {
  const start = Date.UTC(2026, 0, 1);
  const text = Array.from({ length: 20_000 }, (_, i) => {
    const d = new Date(start + i * 60_000 * 20);
    return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/26, ${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, "0")} - ${i % 3 ? "Riya" : "Me"}: message ${i} ${"word ".repeat(i % 12)}`;
  }).join("\n");
  const began = performance.now();
  expect(read(text).lines).toHaveLength(20_000);
  expect(performance.now() - began).toBeLessThan(2000);
});

describe("pasted chats", () => {
  it("keep their times when WhatsApp's are there, even without a year", () => {
    expect(parsePasted("[13/11, 9:41 pm] Riya: Hi\n[13/11, 9:42 pm] Me: Hello", "Riya", now)).toEqual([line("2026-11-13T16:11:00.000Z", "Riya", "Hi"), line("2026-11-13T16:12:00.000Z", "Me", "Hello")]);
    expect(parsePasted("[20/12, 9:41 pm] Riya: Hi", "Riya", now)[0].at).toBe("2025-12-20T16:11:00.000Z");
  });
  it("read names without times", () => {
    const lines = parsePasted(CHAT_EXAMPLE, "Nila Varma", now);
    expect(lines).toHaveLength(7);
    expect(lines.map((l) => l.sender)).toEqual(["Nila Varma", "Nila Varma", "You", "Nila Varma", "Nila Varma", "You", "Nila Varma"]);
    expect(lines.every((l) => l.at === null)).toBe(true);
  });
  it("read Instagram, and leave out what the app wrote", () => {
    const lines = parsePasted(INSTAGRAM_CHAT_EXAMPLE, "Nila", now);
    expect(lines.map((l) => [l.sender, l.text.slice(0, 14)])).toEqual([["Nila", "Heyy love this"], ["You", "Thank you! Tha"], ["Nila", "yess hostel ro"], ["You", "Lovely. When d"], ["Nila", "before 5 Janua"]]);
  });
  it("give plain text to the customer", () => expect(parsePasted("need 40 posters\nSize: A3", "Riya", now).map((l) => l.text)).toEqual(["need 40 posters", "Size: A3"]));
});
