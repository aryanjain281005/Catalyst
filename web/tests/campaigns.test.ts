import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business, SocialPost } from "@/lib/data/types";
import { proseProblem } from "@/lib/llm/prose";
import type { Provider } from "@/lib/llm/providers";
import { checkCampaign, checkFindings, gatherFacts, getCampaign, getRun, launchCampaign, listCampaigns, listSegments, nextStep, restatesFilter, startRun } from "@/lib/services/campaigns";
import { changeContent, createContent, listContent } from "@/lib/services/content";
import { listLeads } from "@/lib/services/leads";
import { bestTime, changePost, listPosts, planPosts, postDue, suggestCaptions } from "@/lib/services/posts";
import { addDays, indiaDay, toIndiaInput } from "@/lib/time";

const now = new Date("2026-12-14T06:30:00Z");
const later = (days: number) => new Date(now.getTime() + days * 86_400_000);
const says = (...replies: object[]) => {
  const complete = vi.fn(async () => JSON.stringify(replies.shift() ?? {}));
  return { name: "fake", model: () => "fake", available: () => true, complete } satisfies Provider;
};

const plan = { name: "Fest walls", key_message: "Fifty posters, one file", audience: "Club leads", for_researcher: "Who buys", for_writer: "Keep it light" };
const research = { findings: [{ fact: "F1", insight: "This group is worth a focused push." }, { fact: "F2", insight: "Show one finished club wall, then ask for the file." }] };
const post = (day: number, caption = `Posters for day ${day}`) => ({ title: `Post ${day}`, platform: "instagram", day, caption, hashtags: ["#posters"] });
const draft = { posts: [post(0), post(2), post(4)], email: { subject: "Your fest", body: "Hi, shall we print?" }, ad: { headline: "Fest posters", body: "Send the file." } };
const approved = { approved: true, summary: "On brief.", fixes: [] };
const rejected = { approved: false, summary: "Two posts repeat.", fixes: [{ where: "Post 2", problem: "Same idea as post 1", fix: "Use a new angle" }] };

const briefs = { briefs: ["Wall one", "Wall two", "Wall three"].map((headline, i) => ({ post: i + 1, subject: "A club wall full of posters", layout: "Picture on top, words below", colours: [{ colour: "#e0146c", use: "background" }, { colour: "#ffffff", use: "words" }], headline, small_text: "" })) };

let db: Db;
let business: Business;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
const start = async () => {
  const [segment] = await listSegments(db);
  return startRun(db, { segment_id: segment.id, new_segment: null, goal: "Win bulk orders", budget: 5000, days: 10, platforms: ["instagram"] });
};
async function runAll(id: string, provider: Provider) {
  for (let i = 0; i < 8; i++) if ((await nextStep(db, business, id, now, [provider]))!.current_step === "done") break;
  return (await getRun(db, id))!;
}

describe("writing rules", () => {
  const rules = { prices: [299] };
  it.each(["Get a free print", "20% off", "A giveaway", "Only ₹199", "Hi [name]", "We noticed you", "Data shows blank walls lower morale", "Quick turn, simple upload",
    "Only ₹299/- each, or ₹199/-", "Just 199 rupees", "Rs. 199 each", "INR 199 flat", "Rs199 only", "Yours in 2 days", "Same day, every day", "Get it by tomorrow", "Your posters in two weeks", "Ready by Friday", "Free shipping this week", "Cashback on every order", "BOGO on A3", "Buy one, get one", "Shipping at no extra cost"])("reject %s", (t) => expect(proseProblem(t, rules)).not.toBeNull());
  it.each(["Feel free to reply", "A drama-free fest", "Prints from ₹299", "Twelve photos, one evening", "₹299/- each", "299 rupees a print", "Rs. 299 each", "INR 299 flat", "Your fest is in two weeks.", "Let us know by Friday?", "Quick question about your wall"])("allow %s", (t) => expect(proseProblem(t, rules)).toBeNull());
});

describe("agent checks", () => {
  const facts = [{ id: "F1", fact: "12 leads worth ₹45,000" }];
  it("reject findings without a real fact or with invented numbers", () => {
    expect(checkFindings({ findings: [{ fact: "F9", insight: "x" }] }, facts)).toMatch(/no fact/);
    expect(checkFindings({ findings: [{ fact: "F1", insight: "That is 30 leads" }] }, facts)).toMatch(/30/);
    expect(checkFindings({ findings: [{ fact: "F1", insight: "12 leads worth ₹45,000 is a good base" }] }, facts)).toBeNull();
  });
  it("tell 7 orders from 7 days, and ₹45,000 from 45,000 leads", () => {
    const only = (fact: string, insight: string) => checkFindings({ findings: [{ fact: "F1", insight }] }, [{ id: "F1", fact }]);
    expect(only("3 orders in the last 7 days", "7 orders is a start")).toMatch(/7 \(order\)/);
    expect(only("12 leads worth ₹45,000", "45,000 leads wait")).toMatch(/45,000 \(lead\)/);
    expect(only("Reach grew 12%", "12 leads came in")).toMatch(/12 \(lead\)/);
    expect(only("12 leads worth ₹45,000", "12 people, about 45,000 in value")).toBeNull();
    expect(only("Two orders", "2 orders, sold as A3")).toBeNull();
  });
  it("reject findings that only say who the segment is", () => {
    const segment = { name: "Campus clubs", filter: { interest: "Bulk event posters", source: ["instagram" as const] } };
    for (const s of ["These leads all want bulk event posters.", "The segment came from Instagram.", "Focus on leads interested in event posters"]) expect(restatesFilter(s, segment), s).toBe(true);
    for (const s of ["Bulk event posters convert better here: 3 of 9 bought.", "Evening posts reach more of them."]) expect(restatesFilter(s, segment), s).toBe(false);
  });
  it("reject drafts that miss a platform, run past the end or invent a price", () => {
    const input = { goal: "g", budget: 1, days: 10, platforms: ["instagram" as const] };
    const check = (d: object, i = input) => checkCampaign({ ...draft, ...d } as never, i, business);
    expect(check({})).toBeNull();
    expect(check({ posts: draft.posts.slice(1) })).toMatch(/exactly 3/);
    expect(check({}, { ...input, platforms: ["instagram", "x"] as never })).toMatch(/exactly 4/);
    expect(check({ posts: [post(0), post(1), post(10)] })).toMatch(/day 10/);
    expect(check({ posts: [post(0), post(1), post(2, "Only ₹1")] })).toMatch(/Post 3 mentions ₹1/);
    expect(check({ ad: { headline: "50% off", body: "x" } })).toMatch(/ad offers/);
  });
});

describe("researcher's facts", () => {
  it("compare the segment with all leads, and leave out what its filter already says", async () => {
    const all = await listLeads(db, now);
    const interest = "Bulk event posters";
    const text = (await gatherFacts(db, all.filter((l) => l.interest === interest), ["instagram"], { interest })).map((f) => f.fact).join("\n");
    expect(text).toMatch(/Average value per lead: ₹[\d,]+ in this segment, ₹[\d,]+ across all/);
    expect(text).toMatch(/closed leads in this segment, \d+ bought \(\d+%\)\. Across all leads, \d+ of \d+ did/);
    expect(text).not.toContain("Products they asked about");
    expect((await gatherFacts(db, all, ["instagram"])).map((f) => f.fact).join("\n")).not.toContain("across all");
  });
  it("never divide by zero", async () => {
    expect(JSON.stringify(await gatherFacts(db, [], ["instagram"]))).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe("campaign run", () => {
  it("goes through five agents and saves drafts only", async () => {
    const run = (await start())!;
    const view = await runAll(run.id, says(plan, research, draft, approved, briefs));
    expect(view.steps.map((s) => s.agent)).toEqual(["supervisor", "researcher", "writer", "reviewer", "designer"]);
    expect(view.run).toMatchObject({ status: "completed", revision_count: 0 });
    const campaign = (await getCampaign(db, view.run.campaign_id!))!;
    expect(campaign.campaign).toMatchObject({ name: "Fest walls", status: "draft", starts_on: "2026-12-15", ends_on: "2026-12-24", created_by: "ai" });
    expect(campaign.posts.map((p) => p.status)).toEqual(["draft", "draft", "draft"]);
    expect(campaign.posts.map((p) => [p.caption, p.poster_brief!.headline])).toEqual([["Posters for day 0", "Wall one"], ["Posters for day 2", "Wall two"], ["Posters for day 4", "Wall three"]]);
    expect(campaign.items.map((i) => i.type).sort()).toEqual(["ad", "email", "social", "social", "social"]);
  });

  it("sends the writer back once when the reviewer objects, and tells it why", async () => {
    const run = (await start())!;
    const provider = says(plan, research, draft, rejected, draft, rejected);
    const view = await runAll(run.id, provider);
    expect(view.steps.map((s) => s.agent)).toEqual(["supervisor", "researcher", "writer", "reviewer", "writer", "reviewer"]);
    const revision = (provider.complete.mock.calls as unknown as [{ messages: { text: string }[] }][])[4][0].messages[0].text;
    expect(revision).toContain("Use a new angle");
    const asked = (provider.complete.mock.calls as unknown as [{ messages: { text: string }[] }][])[3][0].messages[0].text;
    for (const part of ["assignment", "brief", "findings", "facts", "draft"]) expect(JSON.parse(asked), part).toHaveProperty(part);
    expect((await getCampaign(db, view.run.campaign_id!))!.brief.review).toMatchObject({ approved: false, revisions: 1 });
  });

  it("saves the campaign even when the posters can't be briefed", async () => {
    const run = (await start())!;
    const view = await runAll(run.id, says(plan, research, draft, approved));
    expect(view.run.status).toBe("completed");
    expect((await getCampaign(db, view.run.campaign_id!))!.posts.map((p) => p.poster_brief)).toEqual([null, null, null]);
  });

  it("stays on the same step after a failure, so it can be retried", async () => {
    const run = (await start())!;
    await nextStep(db, business, run.id, now, [says(plan)]);
    await expect(nextStep(db, business, run.id, now, [says({}, {}, {})])).rejects.toThrow();
    expect((await getRun(db, run.id))!.run).toMatchObject({ current_step: "researcher", status: "running" });
    await nextStep(db, business, run.id, now, [says(research)]);
    expect((await getRun(db, run.id))!.run.current_step).toBe("writer");
  });

  it("refuses a segment with nobody in it", async () =>
    expect(startRun(db, { segment_id: null, new_segment: { name: "Nobody", status: null, source: null, interest: "Submarine" }, goal: "Sell", budget: 0, days: 5, platforms: ["x"] })).rejects.toThrow(/No leads/));

  it("launches once, moving a late plan forward as a whole", async () => {
    const run = (await start())!;
    const id = (await runAll(run.id, says(plan, research, draft, approved))).run.campaign_id!;
    await launchCampaign(db, id, later(3));
    const { campaign, posts, items } = (await getCampaign(db, id))!;
    expect(campaign.status).toBe("active");
    expect(posts.every((p) => p.status === "scheduled" && Date.parse(p.scheduled_at!) > later(3).getTime())).toBe(true);
    expect(items.every((i) => i.status === "approved")).toBe(true);
    const moved = Math.round((Date.parse(campaign.starts_on!) - Date.parse("2026-12-15")) / 86_400_000);
    expect(moved).toBeGreaterThan(0);
    expect(campaign.ends_on).toBe(addDays("2026-12-24", moved));
    await expect(launchCampaign(db, id, later(3))).rejects.toThrow(/already/);
  });

  it("reports results that add up to the stored rows", async () => {
    const { campaigns } = await listCampaigns(db);
    const leads = await db.list("leads");
    for (const c of campaigns) expect(c.results.leads).toBe(leads.filter((l) => l.campaign_id === c.id).length);
    expect(campaigns.some((c) => c.results.roi !== null)).toBe(true);
  });
});

describe("two tabs at once", () => {
  it("save one campaign, and launch it once", async () => {
    const run = (await start())!;
    const provider = says(plan, plan, research, research, draft, draft, approved, approved, briefs, briefs);
    for (let i = 0; i < 5; i++) await Promise.all([nextStep(db, business, run.id, now, [provider]), nextStep(db, business, run.id, now, [provider])]);
    const done = (await getRun(db, run.id))!.run;
    expect(done).toMatchObject({ status: "completed", current_step: "done" });
    const saved = (await db.list("campaigns")).filter((c) => c.name === plan.name);
    expect(saved.map((c) => c.id)).toEqual([done.campaign_id]);
    const launches = await Promise.allSettled([launchCampaign(db, saved[0].id, now), launchCampaign(db, saved[0].id, now)]);
    expect(launches.map((l) => l.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
});

describe("best time", () => {
  const past = (hour: string, reach: number): SocialPost => ({
    id: "", business_id: "", created_at: "", content_item_id: null, campaign_id: null, platform: "instagram", caption: "", hashtags: [],
    scheduled_at: new Date(`2026-12-01T${hour}:30:00+05:30`).toISOString(), time_reason: null, poster_brief: null, status: "posted_mock", metrics: { reach }, created_by: "demo", recorded: false,
  });
  it("picks the hour that reached most, and needs two posts to trust it", () => {
    expect(bestTime("instagram", [past("19", 900), past("19", 1100), past("10", 400), past("21", 1200)])).toMatchObject({ hour: 19, minute: 30, reason: expect.stringContaining("1,000") });
  });
  it("recommends nothing that did worse than the rest", () =>
    expect(bestTime("instagram", [past("20", 400), past("20", 420), past("10", 900)])).toMatchObject({ hour: 19, reason: expect.stringMatching(/No time stands out/) }));
  it("says so when there is too little to compare", () => expect(bestTime("x", [past("19", 900)])).toMatchObject({ hour: 19, reason: expect.stringMatching(/aren't enough/) }));
  it("never puts two posts on one platform on the same day", () => {
    const days = planPosts([{ platform: "x", day: 0 }, { platform: "x", day: 0 }, { platform: "facebook", day: 0 }], [], now).map((p) => [p.platform, indiaDay(new Date(p.scheduled_at))]);
    expect(days).toEqual([["x", "2026-12-15"], ["x", "2026-12-16"], ["facebook", "2026-12-15"]]);
  });
});

describe("posts and content", () => {
  const upcoming = async () => (await db.list("social_posts", { eq: { status: "scheduled" }, order: { by: "scheduled_at" } }))[0];

  it("move on the calendar, but not into the past or once posted", async () => {
    const p = await upcoming();
    expect(await changePost(db, p.id, { action: "move", scheduled_at: later(9).toISOString() }, now)).toMatchObject({ scheduled_at: later(9).toISOString(), time_reason: null });
    await expect(changePost(db, p.id, { action: "move", scheduled_at: later(-1).toISOString() }, now)).rejects.toThrow(/future/);
    const [old] = await db.list("social_posts", { eq: { status: "posted_mock" }, limit: 1 });
    await expect(changePost(db, old.id, { action: "delete" }, now)).rejects.toThrow(/already went out/);
  });

  it("only come due once approved, without inventing results", async () => {
    const p = await upcoming();
    await changePost(db, p.id, { action: "unapprove" }, now);
    await postDue(db, later(60));
    expect((await db.get("social_posts", p.id))!.status).toBe("draft");
    await changePost(db, p.id, { action: "save", caption: "New", hashtags: ["#a"], scheduled_at: later(1).toISOString(), approve: true }, now);
    await postDue(db, later(2));
    expect(await db.get("social_posts", p.id)).toMatchObject({ status: "due", metrics: {} });
    expect(await changePost(db, p.id, { action: "move", scheduled_at: later(5).toISOString() }, later(2))).toMatchObject({ status: "scheduled" });
  });

  it("stores real results for a post the owner published, and learns the best time from them", async () => {
    const p = await upcoming();
    await expect(changePost(db, p.id, { action: "results", reach: 5, likes: 1, comments: 0 }, now)).rejects.toThrow(/Mark this post as posted/);
    await changePost(db, p.id, { action: "unapprove" }, now);
    await expect(changePost(db, p.id, { action: "posted" }, now)).rejects.toThrow(/Approve/);
    await changePost(db, p.id, { action: "save", caption: p.caption, hashtags: [], scheduled_at: later(1).toISOString(), approve: true }, now);
    expect(await changePost(db, p.id, { action: "posted" }, now)).toMatchObject({ status: "posted", scheduled_at: now.toISOString() });
    expect(await changePost(db, p.id, { action: "results", reach: 90_000, likes: 12, comments: null }, now)).toMatchObject({ metrics: { reach: 90_000, likes: 12 } });
    const posted = await db.list("social_posts", { in: { status: ["posted", "posted_mock"] } });
    const again = { ...posted.find((x) => x.id === p.id)!, id: "again" };
    expect(bestTime(p.platform, [...posted, again]).hour).toBe(12);
    const [sample] = await db.list("social_posts", { eq: { status: "posted_mock" }, limit: 1 });
    await expect(changePost(db, sample.id, { action: "results", reach: 1, likes: 1, comments: 1 }, now)).rejects.toThrow(/sample post/);
  });

  it("adapts one idea to every chosen platform", async () => {
    const versions = (["instagram", "x"] as const).map((platform) => ({ platform, caption: `For ${platform}`, hashtags: ["#posters"] }));
    const request = { type: "social" as const, topic: "Dorm walls", platforms: ["instagram" as const, "x" as const], campaign_id: null };
    const item = await createContent(db, business, request, now, [says({ title: "Dorm", versions: [versions[0]] }, { title: "Dorm", versions })]);
    const view = (await listContent(db)).items.find((i) => i.id === item.id)!;
    expect(view.posts.map((p) => [p.platform, p.status]).sort()).toEqual([["instagram", "draft"], ["x", "draft"]]);
    await changeContent(db, item.id, { action: "delete" });
    expect(await db.list("social_posts", { eq: { content_item_id: item.id } })).toHaveLength(0);
  });

  it("puts approved content back to draft when it is edited", async () => {
    const item = await createContent(db, business, { type: "email", topic: "Fest", platforms: [], campaign_id: null }, now, [says({ title: "Fest", body: "Hi" })]);
    expect(await changeContent(db, item.id, { action: "approve" })).toMatchObject({ status: "approved" });
    expect(await changeContent(db, item.id, { action: "save", title: "Fest", body: "Changed" })).toMatchObject({ status: "draft" });
  });

  it("offers caption ideas that fit the platform", async () => {
    const p = await upcoming();
    const result = await suggestCaptions(db, business, p.id, { caption: "x", tweak: "shorter" }, [says({ captions: ["Now 90% off", "b"] }, { captions: ["a", "b"] })]);
    expect(result).toEqual({ captions: ["a", "b"], recorded: false });
  });

  it("lists a month in Indian time", async () => {
    const posts = await listPosts(db, "2026-12-01", "2026-12-31");
    expect(posts.length).toBeGreaterThan(0);
    expect(posts.every((p) => toIndiaInput(p.scheduled_at!).startsWith("2026-12"))).toBe(true);
  });
});
