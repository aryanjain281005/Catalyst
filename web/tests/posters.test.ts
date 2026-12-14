import { beforeEach, describe, expect, it, vi } from "vitest";
import { contrast, textOn } from "@/lib/colours";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import type { Provider } from "@/lib/llm/providers";
import { businessSchema } from "@/lib/services/business";
import { changePost } from "@/lib/services/posts";
import { briefTask, checkBriefs, writeBriefs } from "@/lib/services/posters";

const now = new Date("2026-12-14T06:30:00Z");
const brief = { post: 1, subject: "A hostel wall with twelve trip photos", layout: "Photos fill the top, words sit in a band below", colours: [{ colour: "#E0146C", use: "band" }, { colour: "#ffffff", use: "words" }], headline: "Your wall called", small_text: "" };
const english = [{ platform: "instagram" as const, caption: "Your wall called. It's bored. A3 posters are ₹299." }];

let db: Db;
let business: Business;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
const says = (...replies: object[]) => {
  const asked: string[] = [];
  const provider: Provider = { name: "fake", model: () => "fake", available: () => true, complete: async (q) => { asked.push(JSON.stringify(q)); return JSON.stringify(replies.shift() ?? {}); } };
  return { asked, provider };
};

describe("a poster brief", () => {
  const check = (change: object, posts = english, shop = business) => checkBriefs([{ ...brief, ...change }], posts, shop);
  it("passes when it keeps to the caption and the brand", () => expect(check({})).toBeNull());
  it.each([
    [{ colours: [{ colour: "#123456", use: "band" }, { colour: "#ffffff", use: "words" }] }, /not a brand colour/],
    [{ headline: "Only ₹199 today" }, /given prices/], [{ headline: "Flat 20% off" }, /discount/], [{ small_text: "Yours in 2 days" }, /delivery time/],
    [{ headline: "One two three four five six seven eight nine" }, /too many words/], [{ subject: "Spider-Man pointing at a blank wall" }, /famous/], [{ post: 2 }, /numbered 1 to 1/],
  ])("is sent back for %j", (change, why) => expect(check(change)).toMatch(why));
  it("has its words in the language of the caption", () => {
    const hindi = [{ platform: "instagram" as const, caption: "अपनी दीवार को नया रूप दीजिए।" }];
    expect(check({}, hindi)).toMatch(/not in Hindi/);
    expect(check({ headline: "दीवार बोर हो रही है" }, hindi)).toBeNull();
    expect(check({ headline: "दीवार बोर हो रही है" })).toMatch(/Hindi script/);
    expect(briefTask(business, hindi).system).toMatch(/Devanagari/);
    expect(briefTask(business, english).system).not.toMatch(/Devanagari/);
  });
  it("uses colour names when the shop has no brand colours", () => {
    const plain = { ...business, brand_colours: [] };
    expect(check({}, english, plain)).toMatch(/plain name/);
    expect(check({ colours: [{ colour: "Deep blue", use: "band" }, { colour: "white", use: "words" }] }, english, plain)).toBeNull();
  });
});

describe("writing a brief from a post", () => {
  it("saves it on the post, and remembers which caption it was for", async () => {
    const [post] = await db.list("social_posts", { eq: { status: "scheduled", platform: "instagram" } });
    const { provider } = says({ briefs: [{ ...brief, colours: [{ colour: "#123456", use: "x" }, { colour: "#ffffff", use: "y" }] }] }, { briefs: [brief] });
    const [saved] = await writeBriefs(db, business, { post_ids: [post.id] }, [provider]);
    expect(saved.poster_brief).toMatchObject({ headline: "Your wall called", caption: post.caption, recorded: false, colours: [{ colour: "#e0146c" }, { colour: "#ffffff" }] });
    await changePost(db, post.id, { action: "save", caption: "Something else", hashtags: [], scheduled_at: post.scheduled_at, approve: false }, now);
    expect((await db.get("social_posts", post.id))!.poster_brief!.caption).toBe(post.caption);
  });
  it("matches briefs to posts by number, not by order", async () => {
    const posts = (await db.list("social_posts", { eq: { status: "scheduled" } })).slice(0, 2);
    const { provider } = says({ briefs: [{ ...brief, post: 2, headline: "Second" }, { ...brief, post: 1, headline: "First" }] });
    const saved = await writeBriefs(db, business, { post_ids: posts.map((p) => p.id) }, [provider]);
    expect(saved.map((p) => p.poster_brief!.headline)).toEqual(["First", "Second"]);
  });
  it("refuses a post that is gone", async () => expect(writeBriefs(db, business, { post_ids: [crypto.randomUUID()] }, [says().provider])).rejects.toThrow(/no longer exists/));
});

describe("brand colours", () => {
  const colours = businessSchema.shape.brand_colours;
  it("are six-digit codes, without repeats", () => {
    expect(colours.parse(["#E0146C", "#e0146c", "#ffffff"])).toEqual(["#e0146c", "#ffffff"]);
    expect(colours.safeParse(["red"]).success).toBe(false);
    expect(colours.safeParse(Array(7).fill("#000000")).success).toBe(false);
  });
  it("always get readable text in the preview", () => {
    for (const paper of [...business.brand_colours, "#808080"]) expect(contrast(paper, textOn(paper))).toBeGreaterThanOrEqual(3);
  });
});
