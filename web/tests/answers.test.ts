import { describe, expect, it } from "vitest";
import { normalizeQuestion, spans, topicOf, type Answer } from "@/lib/llm/answers";
import { proseProblem, type ProseRules } from "@/lib/llm/prose";

const fact = (topic: Answer["topic"], question: string, answer: string): Answer => ({ topic, question, answer });
const CITY = fact("delivery", "How long does delivery take?", "3–4 days within the city, about a week outside it.");
const PLAIN = fact("delivery", "How long does delivery take?", "Delivery takes 3–4 days.");
const FREE = fact("delivery", "Is delivery free?", "Delivery is free in the city.");
const TEXT = fact("customisation", "Can you add a name?", "Adding a name or text is free.");
const PAY = fact("payment", "How can I pay?", "UPI works. Half in advance, the rest on delivery.");
const BULK = fact("pricing_policy", "Is there a discount?", "10% off above 100 prints.");
const judge = (text: string, answers: Answer[], more: Partial<ProseRules> = {}) => proseProblem(text, { prices: [299], answers, ...more });

describe("a saved delivery time", () => {
  it.each([
    ["Delivery takes 3-4 days.", "english"], ["We deliver in 3 to 4 days.", "english"], ["Your poster arrives within three to four days.", "english"],
    ["Aapka poster 3–4 din mein mil jayega, order karna hai kya?", "hinglish"], ["Delivery mein 3 se 4 din lagte hain, aapko kab chahiye?", "hinglish"], ["डिलीवरी में 3 से 4 दिन लगते हैं।", "hindi"], ["आपका पोस्टर ३-४ दिन में पहुंच जाएगा।", "hindi"],
  ] as const)("allows %j", (text, language) => expect(judge(text, [PLAIN], { language })).toBeNull());
  it.each([
    ["We deliver in 2 days.", "english"], ["Same day delivery!", "english"], ["Delivery takes 3 days.", "english"], ["Delivery: 2 days", "english"], ["Delivery takes 3-4 hours.", "english"], ["We deliver in 3-4 working days.", "english"],
    ["Delivery takes 3-4 days, or 1 day if you hurry.", "english"], ["We deliver in 3-4 days, by Friday.", "english"], ["Fast delivery in 3-4 days.", "english"],
    ["Aapka poster 2 din mein mil jayega, theek hai kya?", "hinglish"], ["Kal tak deliver ho jayega, aapko chahiye kya?", "hinglish"], ["डिलीवरी 2 दिन में हो जाएगी।", "hindi"],
  ] as const)("refuses %j", (text, language) => expect(judge(text, [PLAIN], { language })).toMatch(/delivery time|promise/));
  it("still refuses everything when nothing was saved", () => expect(judge("Delivery takes 3-4 days.", [])).toMatch(/has not agreed to/));
  it("is proven only by a delivery answer", () => expect(judge("We deliver in 3-4 days.", [fact("other", "Proofs?", "We share a proof in 3-4 days.")])).toMatch(/saved answers/));
});

describe("a condition", () => {
  it.each(["Delivery takes 3-4 days in the city and about a week outside.", "Within the city we deliver in 3 to 4 days.", "Are you in the city? Then delivery takes 3-4 days.", "Outside the city, delivery takes a week."])("may be kept: %j", (text) => expect(judge(text, [CITY])).toBeNull());
  it.each(["We deliver in 3-4 days.", "We deliver outside the city in 3-4 days.", "Delivery takes a week in the city."])("may not be dropped or swapped: %j", (text) => expect(judge(text, [CITY])).toMatch(/saved answers/));
  it("works in Hindi and Hinglish", () => {
    expect(judge("City mein 3 se 4 din, bahar ek hafta lagta hai delivery mein.", [CITY], { language: "hinglish" })).toBeNull();
    expect(judge("शहर में डिलीवरी 3 से 4 दिन में हो जाती है।", [CITY], { language: "hindi" })).toBeNull();
    expect(judge("शहर के बाहर डिलीवरी 3 से 4 दिन में हो जाती है।", [CITY], { language: "hindi" })).not.toBeNull();
  });
});

describe("terms, free things and discounts", () => {
  it.each([
    ["Delivery is free in the city.", FREE], ["You get free delivery in the city.", FREE], ["We can add your name for free.", TEXT], ["Adding text is free.", TEXT], ["UPI works. You pay half in advance and the rest on delivery.", PAY], ["You get 10% off above 100 prints.", BULK],
  ])("allows %j", (text, known) => expect(judge(text, [known])).toBeNull());
  it.each([
    ["Free delivery!", FREE], ["Delivery is free.", FREE], ["Free delivery in the city and a free mug.", FREE], ["We can frame it for free.", TEXT], ["Cash on delivery works too.", PAY], ["Pay 20% in advance.", PAY], ["Full refund if you don't like it.", PAY],
    ["You get 20% off above 100 prints.", BULK], ["You get 10% off.", BULK], ["You get 10% off above 50 prints.", BULK],
  ])("refuses %j", (text, known) => expect(judge(text, [known])).not.toBeNull());
  it("leaves prices to the product list", () => expect(judge("Our posters cost ₹500.", [fact("payment", "Advance?", "₹500 advance.")])).toMatch(/₹500/));
});

it("reads the same time in any wording", () => {
  for (const t of ["3–4 days", "3-4 days", "3 to 4 days", "three to four days", "3 se 4 din", "3 से 4 दिन", "teen se char din"]) expect(spans(t).map((s) => s.key), t).toEqual(["3-4 day"]);
  expect(spans("a week, 7 days, ek hafta, एक हफ़्ता, 24 hours, 5 business days, A3 posters, 2 prints").map((s) => s.key)).toEqual(["7-7 day", "7-7 day", "7-7 day", "7-7 day", "24-24 hour", "5-5 working day"]);
});

describe("the same question in other words", () => {
  const key = (q: string) => normalizeQuestion(q, ["Rohan", "Framed poster"]);
  it.each(["They asked about delivery time.", "Rohan asked how fast you deliver", "Delivery time for framed posters", "Lead asked about delivery time – we don’t have that info yet.", "How many days for delivery?", "When will I get it if I order today?", "How long does delivery take?"])("%j", (q) => {
    if (q.includes("today")) return expect(key(q)).toContain("time");
    expect(key(q)).toBe("deliver time");
  });
  it("keeps different questions apart", () => {
    expect(key("Do you deliver outside Tamil Nadu?")).not.toBe("deliver time");
    expect(key("Is delivery free?")).toBe("deliver free");
    expect(key("Can I pay by UPI?")).not.toBe(key("Can I pay by card?"));
  });
  it("finds the topic", () => {
    expect(["How fast do you deliver?", "Can I pay by UPI?", "Any discount for bulk?", "Can you add a name?", "Do you have a shop I can visit?", "Are you hiring?"].map(topicOf)).toEqual(["delivery", "payment", "pricing_policy", "customisation", "location", "other"]);
  });
});
