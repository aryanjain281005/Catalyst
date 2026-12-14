import { beforeEach, describe, expect, it, vi } from "vitest";
import { readLeads } from "@/lib/csv";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { LANGUAGES, type Business, type Lead } from "@/lib/data/types";
import { hindiProblem, languageOf, languageProblem } from "@/lib/llm/language";
import { numbers, quantities } from "@/lib/llm/numbers";
import { proseProblem } from "@/lib/llm/prose";
import type { Provider } from "@/lib/llm/providers";
import { businessSchema } from "@/lib/services/business";
import { nextStep, startRun } from "@/lib/services/campaigns";
import { createContent } from "@/lib/services/content";
import { checkDraft, draftFollowups } from "@/lib/services/followups";
import { editLead, newLeadSchema } from "@/lib/services/leads";
import { suggestCaptions, variantProblem } from "@/lib/services/posts";

const now = new Date("2026-12-14T06:30:00Z");
const hindi = { prices: [299, 1299], language: "hindi" as const, names: ["IMPOSTER", "Framed poster"] };
const hinglish = { ...hindi, language: "hinglish" as const };

describe("numbers in Hindi text", () => {
  it.each([
    ["सिर्फ ₹१,२९९ में", 1299], ["केवल 1,299 रुपये", 1299], ["रु. 299 से", 299], ["299 रुपए का पोस्टर", 299], ["बस 299 rupaye", 299], ["Rs 299 mein", 299], ["₹2 हज़ार", 2000], ["₹5 hazaar ka budget", 5000],
  ])("read %s as rupees", (text, value) => expect(quantities(text)).toMatchObject([{ value, unit: "₹" }]));
  it("know days, hours and orders", () => {
    expect(quantities("3 दिन, 24 घंटे, 5 ऑर्डर").map((q) => q.unit)).toEqual(["day", "hour", "order"]);
    expect(quantities("3 din mein 24 ghante").map((q) => q.unit)).toEqual(["day", "hour"]);
    expect(numbers("५० लोग")).toEqual([50]);
  });
});

describe("Hindi writing rules", () => {
  it.each([
    "नमस्ते जया! आपका A3 पोस्टर ₹299 में प्रिंट हो जाएगा।", "क्या आपको Framed poster चाहिए? कीमत ₹१,२९९ है।", "अपनी पसंद की फोटो भेजिए, हम डिज़ाइन बना देंगे।", "आपका फेस्ट दो हफ्ते में है। क्या डिज़ाइन शुरू करें?",
    "शुक्रवार तक बता दीजिए।", "आज ही अपनी फोटो भेजिए।", "एक अच्छी याद छूट न जाए।", "हमने आपके लिए एक कोट तैयार किया है।",
  ])("allow %s", (t) => expect(proseProblem(t, hindi)).toBeNull());
  it.each([
    ["दूसरे पोस्टर पर 20% छूट मिलेगी।", /discount/], ["फ्री डिलीवरी के साथ पोस्टर लीजिए।", /discount/], ["मुफ़्त पोस्टर पाइए।", /discount/], ["आपका पोस्टर 3 दिन में पहुंच जाएगा।", /delivery time/], ["पोस्टर दो दिन में तैयार हो जाएगा।", /delivery time/],
    ["शुक्रवार तक पोस्टर आपके हाथ में होगा।", /delivery time/], ["आज ही आपका पोस्टर मिल जाएगा।", /delivery time/], ["सिर्फ ₹१९९ में पोस्टर लीजिए।", /given prices/], ["सिर्फ 199 रुपये में पोस्टर लीजिए।", /given prices/],
    ["यह पोस्टर दो सौ रुपये का है।", /price in words/], ["हमने देखा कि आप पोस्टर ढूंढ रहे थे।", /watching/], ["रिसर्च के अनुसार पोस्टर कमरे को अच्छा बनाते हैं।", /evidence/], ["Your framed poster is ready to print.", /not in Hindi/], ["Aapka poster taiyaar hai, dekhiye.", /not in Hindi/],
  ])("reject %s", (t, why) => expect(proseProblem(t, hindi)).toMatch(why));
});

describe("Hinglish writing rules", () => {
  it.each([
    "Hi Riya! Aapka A3 poster ₹299 mein print ho jayega.", "Kya aapko Framed poster chahiye? Price ₹1,299 hai.", "Apni favourite photo bhejiye, hum design bana denge.", "Friday tak bata dijiye, kaunsa size chahiye aapko.", "Aaj hi apni photo bhejiye aur poster banao.", "Yeh moment chhoot na jaye, isko poster mein badlo.", "Aapka fest do hafte mein hai. Design shuru karein?",
  ])("allow %s", (t) => expect(proseProblem(t, hinglish)).toBeNull());
  it.each([
    ["Aapko dusre poster par 20% chhoot milegi.", /discount/], ["Aapke liye muft poster hai.", /discount/], ["Aapka poster 3 din mein pahunch jayega.", /delivery time/], ["Aapka poster kal tak mil jayega.", /delivery time/], ["Aaj hi aapka poster mil jayega.", /delivery time/],
    ["Sirf ₹199 mein aapka poster.", /given prices/], ["Sirf 199 rupaye mein aapka poster.", /given prices/], ["Yeh poster do sau rupaye ka hai.", /price in words/], ["Humne dekha ki aap poster dhoondh rahe the.", /watching/], ["Research ke mutabik aapke room ko poster chahiye.", /evidence/],
    ["Your framed poster is ready to print whenever you want it.", /in English/], ["आपका पोस्टर तैयार है।", /Devanagari/],
  ])("reject %s", (t, why) => expect(proseProblem(t, hinglish)).toMatch(why));
});

describe("English writing rules", () => {
  it("still hold, and refuse Hindi script and Hindi offers", () => {
    expect(proseProblem("Your A3 poster is ₹299.", { prices: [299] })).toBeNull();
    expect(proseProblem("Your poster, आपका पोस्टर", { prices: [] })).toMatch(/Hindi script/);
    expect(hindiProblem("Buy a poster, get one muft")).toMatch(/discount/);
  });
});

describe("telling the three languages apart", () => {
  it.each([["आपका पोस्टर", "hindi"], ["Aapka poster ready hai", "hinglish"], ["Your poster is ready", "english"]] as const)("%s is %s", (text, language) => expect(languageOf(text)).toBe(language));
  it("lets product names stay in Latin letters", () => {
    expect(languageProblem("IMPOSTER Framed poster लीजिए", "hindi", hindi.names)).toBeNull();
    expect(languageProblem("IMPOSTER Framed poster लीजिए", "hindi")).not.toBeNull();
  });
});

describe("stalling", () => {
  const check = (body: string, language: "hindi" | "hinglish") => checkDraft([{ channel: "whatsapp", days_from_now: 0, time_of_day: "morning" as const, subject: "", body }], { ...hindi, language, channels: ["whatsapp"], count: 1 });
  it("is caught in both", () => {
    expect(check("हम जल्द ही आपको बताएंगे।", "hindi")).toMatch(/open_questions/);
    expect(check("पता करके बताते हैं।", "hindi")).toMatch(/open_questions/);
    expect(check("Hum check karke aapko batate hain.", "hinglish")).toMatch(/open_questions/);
    expect(check("Aap bataiye, kaunsa size chahiye aapko?", "hinglish")).toBeNull();
  });
});

describe("where the language goes", () => {
  let db: Db;
  let business: Business;
  let lead: Lead;
  beforeEach(async () => {
    const store = demoBusinessStore(createDemoStore(now));
    business = (await store.find())!;
    db = store.db(business.id);
    [lead] = await db.list("leads", { eq: { status: "proposal" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  const says = (...replies: object[]) => {
    const asked: string[] = [];
    const provider: Provider = { name: "fake", model: () => "fake", available: () => true, complete: async (q) => { asked.push(JSON.stringify(q)); return JSON.stringify(replies.shift() ?? {}); } };
    return { asked, provider };
  };
  const draft = (body: string) => ({ messages: [{ channel: "whatsapp", days_from_now: 0, time_of_day: "morning", subject: "", body }], open_questions: [] });
  const ask = { goal: "Get a reply", channels: ["whatsapp" as const], count: 1 };

  it("uses the lead's language before the shop's", async () => {
    await db.update("leads", lead.id, { language: "hindi", phone: "+91 98765 43210" });
    const english = draft("Hi, still want the poster?");
    const { asked, provider } = says(english, draft("नमस्ते! क्या आपको अब भी पोस्टर चाहिए?"));
    const sequence = await draftFollowups(db, { ...business, language: "hinglish" }, { ...ask, lead_id: lead.id }, now, [provider]);
    expect(asked[0]).toMatch(/Devanagari script/);
    expect(asked).toHaveLength(2); // The English answer was sent back.
    expect((await db.list("followup_messages", { eq: { sequence_id: sequence!.id } }))[0].body).toMatch(/नमस्ते/);
  });

  it("falls back to the shop's language", async () => {
    await db.update("leads", lead.id, { phone: "+91 98765 43210" });
    const { asked, provider } = says(draft("Hi! Kya aapko abhi bhi poster chahiye?"));
    await draftFollowups(db, { ...business, language: "hinglish" }, { ...ask, lead_id: lead.id }, now, [provider]);
    expect(asked[0]).toMatch(/Hinglish/);
  });

  it("reaches content, and a piece can use another language", async () => {
    const { asked, provider } = says({ title: "कैफे", body: "अपने कैफे की दीवार सजाइए।" });
    const { items } = await createContent(db, business, { type: "ad", topic: "Cafe walls", platforms: [], campaign_id: null, language: "hindi" }, now, [provider]).then((r) => ({ items: [r].flat() }));
    expect(asked[0]).toMatch(/Devanagari/);
    expect(JSON.stringify(items)).toMatch(/कैफे/);
  });

  it("reaches the campaign writer but not the planner", async () => {
    const [segment] = await db.list("segments");
    const shop = { ...business, language: "hindi" as const };
    const run = (await startRun(db, { segment_id: segment.id, new_segment: null, goal: "Win orders", budget: 500, days: 10, platforms: ["instagram"] }))!;
    const { asked, provider } = says(
      { name: "Walls", key_message: "One file", audience: "Clubs", for_researcher: "Who", for_writer: "Light" },
      { findings: [{ fact: "F1", insight: "This group is worth a focused push." }, { fact: "F2", insight: "Show one finished club wall, then ask for the file." }] },
      { posts: [0, 2, 4].map((d, i) => ({ title: `Post ${d}`, platform: "instagram", day: d, caption: ["अपनी दीवार को नया रूप दीजिए।", "कौन सी फोटो पसंद है?", "फाइल भेजिए, पोस्टर बनवाइए।"][i], hashtags: ["#पोस्टर"] })), email: { subject: "आपका फेस्ट", body: "नमस्ते, क्या आपको पोस्टर चाहिए?" }, ad: { headline: "फेस्ट पोस्टर", body: "अपनी फाइल भेजिए।" } },
    );
    for (let i = 0; i < 3; i++) await nextStep(db, shop, run.id, now, [provider]);
    expect(asked.map((a) => /Devanagari/.test(a))).toEqual([false, false, true]);
  });

  it("keeps a caption in the language it is in", async () => {
    const [post] = await db.list("social_posts", { eq: { platform: "instagram" } });
    const { asked, provider } = says({ captions: ["अपनी दीवार सजाइए।", "दीवार को नया रूप दीजिए।"] });
    const result = await suggestCaptions(db, business, post.id, { caption: "अपनी दीवार को सजाइए आज।", tweak: "shorter" }, [provider]);
    expect(asked[0]).toMatch(/Devanagari/);
    expect(result!.captions).toHaveLength(2);
    expect(variantProblem({ platform: "instagram", caption: "अपनी दीवार सजाइए।", hashtags: ["#दीवार"] }, business, "hindi")).toBeNull();
  });

  it("is saved on the shop and the lead, and read from a CSV file", async () => {
    for (const language of LANGUAGES) expect((await editLead(db, lead.id, { language }, now))!.language).toBe(language);
    expect((await editLead(db, lead.id, { language: "" }, now))!.language).toBeNull();
    expect(newLeadSchema.safeParse({ name: "A", phone: "9876543210", language: "french" }).success).toBe(false);
    expect(businessSchema.shape.language.parse(undefined)).toBe("english");
    const file = readLeads("Name,Phone,Language\nAsha,9876543210,हिन्दी\nRavi,9876543211,Hinglish\nMeera,9876543212,Tamil");
    expect("rows" in file && file.rows.map((r) => r.language)).toEqual(["hindi", "hinglish", null]);
  });
});
