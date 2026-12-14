import { expect, it } from "vitest";
import { dateFrom } from "@/lib/chat-import/dates";

/** Tuesday 24 November 2026, in India. */
const said = new Date("2026-11-24T13:18:00Z");
it.each([
  ["by Friday", "2026-11-27"], ["before next Saturday", "2026-11-28"], ["Tuesday", "2026-12-01"], ["शुक्रवार तक", "2026-11-27"], ["shanivar tak", "2026-11-28"],
  ["today", "2026-11-24"], ["tomorrow evening", "2026-11-25"], ["kal tak", "2026-11-25"], ["parso", "2026-11-26"], ["परसों", "2026-11-26"], ["day after tomorrow", "2026-11-26"],
  ["in 3 days", "2026-11-27"], ["2 weeks", "2026-12-08"], ["do din mein", "2026-11-26"], ["5 दिन में", "2026-11-29"],
  ["19 December", "2026-12-19"], ["Dec 19th", "2026-12-19"], ["19th of December", "2026-12-19"], ["14 जनवरी", "2027-01-14"], ["14 January ko", "2027-01-14"], ["10 Jan 2027", "2027-01-10"], ["10 January 2026", "2026-01-10"],
  ["20/12", "2026-12-20"], ["20/12/26", "2026-12-20"], ["2026-12-20", "2026-12-20"], ["5.1", "2027-01-05"],
  ["by the 16th", "2026-12-16"], ["30 tak", "2026-11-30"], ["20 tareekh", "2026-12-20"], ["२० तारीख", "2026-12-20"], ["31st", "2026-12-31"], ["month end", "2026-11-30"],
  ["31 February", null], ["soon", null], ["40 A3", null], ["asap", null], ["may be later", null], ["45 tak", null],
])("reads %j as %s", (words, date) => expect(dateFrom(words, said)).toBe(date));
it("counts from India's day, not the server's", () => expect(dateFrom("tomorrow", new Date("2026-11-24T19:00:00Z"))).toBe("2026-11-26"));
