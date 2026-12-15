import { normalizeQuestion } from "@/lib/llm/answers";
import { DAY_MS, indiaDay, indiaTime } from "@/lib/time";
import type {
  AnswerTopic, ActivityChannel, OrderStatus, Product, QuoteStatus, ActivityType, BuyerType, DemoData, Lead, LeadOrigin, LeadSource, LeadStatus, MessageTest, Platform, Version,
} from "../types";
import { fill } from "@/lib/outreach";
import { chatFor, wanted } from "./chats";
import { radarCards } from "@/lib/services/radar";
import { IMPOSTER } from "./imposter";
import { recordedScore } from "./recorded-scores";
import { FIRST_NAMES, LAST_NAMES, POSTS } from "./text";

export { IMPOSTER } from "./imposter";

const LEAD_COUNT = 168;
/** Two leads who are written to in their own language, so the demo shows it. */
const SPEAKS: Record<string, Lead["language"]> = { "Jaya Kapoor": "hindi", "Riya Mishra": "hinglish" };
const DAYS = 30;
const SEED = 20261214;

const TEST_DAYS = 12;
const HELLO = {
  body_a: "Hi {name}, thanks for asking about the {product}. Do you have a picture ready to print?",
  body_b: "Hi {name}, about your {product}: is it for you, a friend or an event?",
};

const DEMO_ANSWERS: { topic: AnswerTopic; question: string; answer: string }[] = [
  { topic: "delivery", question: "How long does delivery take?", answer: "3 to 4 days within the city, about a week outside it." },
  { topic: "payment", question: "Can I pay by UPI?", answer: "UPI works. Half in advance, the rest on delivery." },
  { topic: "customisation", question: "Can you add a name or text?", answer: "Adding a name or text is free." },
  { topic: "location", question: "Do you have a shop I can visit?", answer: "Not yet, we only deliver. We can send a photo of the print before it leaves." },
];
/** Questions from the chat scripts that the saved answers above don't cover. */
const UNANSWERED = [
  { question: "Is there a discount for ordering more?", asked: /discount/i },
  { question: "Matte or glossy, which is better?", asked: /glossy/i },
];

/** The same greeting in the test's other wording, or null for any other text. Which lead got which one depends on the hour the demo is opened. */
export function otherHello(text: string): string | null {
  const bodies = [HELLO.body_a, HELLO.body_b];
  for (const [i, body] of bodies.entries()) {
    const found = new RegExp(`^${body.replace(/[.?]/g, "\\$&").replace("{name}", "(?<name>.+?)").replace("{product}", "(?<product>.+?)")}$`).exec(text);
    if (found?.groups) return bodies[1 - i].replace("{name}", found.groups.name).replace("{product}", found.groups.product);
  }
  return null;
}

/** Small seeded random generator (mulberry32), so demo mode looks the same on every start. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Has no chat yet, because the Android sample in public/samples is theirs. */
const SAMPLE_LEAD = "Sneha Kulkarni";

/** Engagement points from the plan. Editable per business in scoring_rules. */
export const DEFAULT_SCORING_RULES: { event_type: ActivityType; points: number; daily_cap: number | null }[] = [
  { event_type: "message_opened", points: 5, daily_cap: 2 },
  { event_type: "site_visit", points: 5, daily_cap: 2 },
  { event_type: "link_clicked", points: 10, daily_cap: null },
  { event_type: "reply_received", points: 25, daily_cap: null },
  { event_type: "quote_requested", points: 30, daily_cap: null },
];

const SOURCES: { source: LeadSource; share: number; warmth: number; origins: LeadOrigin[]; channel: ActivityChannel }[] = [
  { source: "instagram", share: 0.36, warmth: 0.38, origins: ["landing_page", "form"], channel: "instagram" },
  { source: "website", share: 0.24, warmth: 0.48, origins: ["landing_page", "form"], channel: "website" },
  { source: "whatsapp", share: 0.2, warmth: 0.56, origins: ["chat"], channel: "whatsapp" },
  { source: "referral", share: 0.12, warmth: 0.7, origins: ["form", "chat"], channel: "whatsapp" },
  { source: "google", share: 0.08, warmth: 0.45, origins: ["landing_page"], channel: "website" },
];

const INTERESTS = [
  { name: "Custom A3 poster", share: 0.34, value: [299, 1196] },
  { name: "Custom A2 poster", share: 0.2, value: [499, 1996] },
  { name: "Photo wall set", share: 0.2, value: [999, 2997] },
  { name: "Framed poster", share: 0.12, value: [1299, 5196] },
  { name: "Bulk event posters", share: 0.14, value: [4999, 24995] },
];

/** Who buys what: clubs and organisers order in bulk, cafes and offices want frames, students buy single posters. */
const BUYERS: Record<string, [BuyerType, number][]> = {
  "Bulk event posters": [["student_club", 0.5], ["event_organiser", 0.25], ["business", 0.15]],
  "Framed poster": [["business", 0.5], ["individual", 0.4]],
};
/**
 * Organised buyers close more often than individuals, as they would in a real print shop: they
 * are twice as common among won leads and half as common among lost ones. The Fit model that
 * learns from a shop's own results finds this rule again, so its test score describes this
 * invented data and nothing else. Takes its own random number, so nothing else about a lead
 * changes. About one lead in ten has no buyer noted.
 */
function buyerOf(interest: string, status: LeadStatus, r: number): BuyerType | null {
  const tilt = status === "won" ? 2 : status === "lost" ? 0.5 : 1;
  const shares = (BUYERS[interest] ?? [["individual", 0.8], ["student_club", 0.07], ["business", 0.05]]).map(([type, share]) => ({ type: type as BuyerType | null, share: type === "individual" ? share : share * tilt }));
  shares.push({ type: null, share: 0.1 });
  r *= shares.reduce((sum, x) => sum + x.share, 0);
  return shares.find(({ share }) => (r -= share) < 0)?.type ?? null;
}

/**
 * Builds a believable month for the demo business. All people are invented:
 * emails use example.com and phone numbers are not real.
 *
 * Lead scores are recorded output of the trained model for exactly these leads
 * (npm run record-scores). Insights and AI text are deliberately absent: those
 * only ever come from real LLM calls.
 */
export function generateDemoData(options: { businessId: string; now: Date; uniqueIds?: boolean; products?: Product[] }): DemoData {
  const { businessId, now, uniqueIds = false, products = IMPOSTER.products } = options;
  let random = seeded(SEED);
  const between = (min: number, max: number) => min + random() * (max - min);
  const int = (min: number, max: number) => Math.floor(between(min, max + 1));
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const weighted = <T extends { share: number }>(items: T[]) => {
    let r = random();
    return items.find((i) => (r -= i.share) < 0) ?? items[items.length - 1];
  };
  const uuid = () => {
    if (uniqueIds) return crypto.randomUUID();
    const hex = Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16)).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
  };
  const base = (at: Date) => ({ id: uuid(), business_id: businessId, created_at: at.toISOString() });
  const start = new Date(now.getTime() - DAYS * DAY_MS);

  const data: DemoData = {
    segments: [], campaigns: [], campaign_runs: [], campaign_metrics: [], chat_imports: [], leads: [], conversations: [], messages: [], extractions: [], business_facts: [], products: [], quotes: [], quote_items: [], orders: [], order_events: [], review_requests: [], referral_codes: [], occasions: [], actions: [], push_subscriptions: [], open_question_log: [], lead_scores: [], fit_models: [], ai_generations: [], scoring_rules: [], lead_activities: [],
    sequences: [], message_tests: [], followup_messages: [], content_items: [], social_posts: [], insights: [], copilot_messages: [],
  };

  data.scoring_rules = DEFAULT_SCORING_RULES.map((r) => ({ ...base(start), ...r, half_life_days: 14, active: true }));

  data.segments = [
    { ...base(start), name: "Campus clubs and events", filter: { interest: "Bulk event posters" } },
    { ...base(start), name: "Instagram leads still open", filter: { source: ["instagram"], status: ["new", "contacted", "qualified"] } },
    { ...base(start), name: "Past customers", filter: { status: ["won"] } },
  ];

  const campaign = (
    segment: number | null, code: string, name: string, goal: string, budget: number, from: number, to: number,
    status: "active" | "completed",
  ) => ({
    ...base(indiaTime(now, from - 1, 11)),
    segment_id: segment === null ? null : data.segments[segment].id,
    name, code, goal, brief: {}, budget,
    starts_on: indiaDay(indiaTime(now, from, 12)),
    ends_on: indiaDay(indiaTime(now, to, 12)),
    status, created_by: "demo" as const,
  });
  data.campaigns = [
    campaign(1, "HOSTEL", "Hostel wall makeover", "Get first orders from students decorating their rooms", 6000, -28, -8, "completed"),
    campaign(0, "FEST", "Fest season bulk prints", "Win bulk poster orders from campus clubs", 9000, -20, 6, "active"),
    campaign(null, "CAFE", "Cafe wall art", "Start conversations with local cafes about framed posters", 4500, -10, 10, "active"),
  ];
  const reach = [
    { impressions: [900, 1900], ctr: 0.021 },
    { impressions: [700, 1500], ctr: 0.028 },
    { impressions: [400, 900], ctr: 0.016 },
  ];
  data.campaigns.forEach((c, i) => {
    const days = Math.round((Date.parse(c.ends_on!) - Date.parse(c.starts_on!)) / DAY_MS) + 1;
    for (let d = 0; d < days; d++) {
      const at = new Date(Date.parse(c.starts_on!) + d * DAY_MS);
      const day = at.toISOString().slice(0, 10);
      if (day > indiaDay(now)) break;
      const impressions = int(reach[i].impressions[0], reach[i].impressions[1]);
      data.campaign_metrics.push({
        ...base(at), campaign_id: c.id, day, impressions,
        clicks: Math.round(impressions * reach[i].ctr * between(0.7, 1.3)),
        spend: Math.round((c.budget / days) * between(0.8, 1.1)),
      });
    }
  });

  const names = new Set<string>();
  for (let n = 0; n < LEAD_COUNT; n++) {
    // Each lead has its own random stream, so its facts never depend on the time of day.
    random = seeded(SEED + (n + 1) * 7919);
    let name = "";
    do name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`; while (names.has(name));
    names.add(name);

    // Arrivals lean slightly towards recent days.
    const daysAgo = Math.floor(DAYS * Math.pow(random(), 1.2));
    let created = indiaTime(now, -daysAgo, int(9, 22), int(0, 59));
    const minutesAgo = int(5, 120); // Drawn every time, so the stream below never shifts.
    if (created > now) created = new Date(now.getTime() - minutesAgo * 60_000);
    const age = (now.getTime() - created.getTime()) / DAY_MS;

    const src = weighted(SOURCES);
    const interest = weighted(INTERESTS);
    const visits = src.source === "whatsapp" ? int(0, 3) : 1 + Math.floor(Math.pow(random(), 2) * 9);
    const pages = visits ? Math.round(between(1, 5.5) * 10) / 10 : 0;
    const timeOnSite = visits ? Math.round(visits * pages * between(18, 75)) : 0;
    const warmth = Math.min(
      0.97, Math.max(0.03, src.warmth + Math.min(timeOnSite / 1600, 0.3) - 0.12 + between(-0.28, 0.28)),
    );

    const running = data.campaigns.filter(
      (c) => indiaDay(created) >= c.starts_on! && indiaDay(created) <= c.ends_on!,
    );
    const matching = running.find((c) =>
      c === data.campaigns[1] ? interest.name === "Bulk event posters"
        : c === data.campaigns[2] ? interest.name === "Framed poster"
          : src.source === "instagram");
    // Someone who wrote on WhatsApp or Instagram has no website numbers, unless they also browsed the site.
    const measured = src.source === "whatsapp" ? visits > 1 : src.source === "instagram" ? visits > 3 : true;
    const leadId = uuid();
    const lead: Lead = {
      id: leadId, business_id: businessId, created_at: created.toISOString(),
      campaign_id: matching && random() < 0.8 ? matching.id : null,
      name,
      email: src.source === "whatsapp" && random() < 0.6 ? null : `${name.toLowerCase().replace(" ", ".")}@example.com`,
      phone: src.source === "instagram" && random() < 0.5 ? null : `+91 00000 ${String(10000 + n * 37).slice(-5)}`,
      instagram: null, // Invented usernames could belong to real people.
      source: src.source, origin: pick(src.origins), status: "new",
      interest: interest.name,
      est_value: Math.round(between(interest.value[0], interest.value[1])),
      buyer_type: null, language: SPEAKS[name] ?? null,
      ...(measured ? { visits, time_on_site: timeOnSite, pages_per_visit: pages } : { visits: null, time_on_site: null, pages_per_visit: null }),
      do_not_email: false, last_contacted_at: null, converted_at: null, is_demo: true,
    };

    const log = (type: ActivityType, channel: ActivityChannel | null, at: Date, body: string, detail = {}) => {
      if (at > now) return false;
      data.lead_activities.push({
        ...base(at), lead_id: leadId, type, channel, body, detail, is_demo: true, occurred_at: at.toISOString(),
      });
      return true;
    };
    const is = (status: LeadStatus) => lead.status === status;
    const move = (status: LeadStatus, at: Date) => {
      if (!log("status_changed", null, at, `Moved from ${lead.status} to ${status}`, { from: lead.status, to: status })) return;
      lead.status = status;
      if (status === "won") lead.converted_at = at.toISOString();
    };

    log("created", src.channel, created, `Asked about: ${interest.name}`);
    let clock = created.getTime();
    const later = (minHours: number, maxHours: number) => new Date((clock += between(minHours, maxHours) * 3_600_000));
    const direct: ActivityChannel = lead.email && random() < 0.45 ? "email" : "whatsapp";

    // Walk the lead forward until it stalls, closes or reaches today.
    if (age > 0.4 && random() < 0.84) {
      const asked = clock;
      const contacted = later(1, 30);
      // Keen leads were answered within the hour more often, and they buy more often: the effect the leak report measures.
      // Only the time of the first reply moves, so every lead's story, and its chat, stay as they were.
      const draw = (contacted.getTime() - asked) / 3_600_000 / 29 - 1 / 29;
      const firstReply = draw < 0.1 + warmth * 0.5 ? new Date(asked + (0.25 + draw * 0.75) * 3_600_000) : contacted;
      // Why a lost lead was lost, from its own draw so the rest of the sample stays the same. Some are never recorded.
      const why = seeded(SEED + (n + 1) * 7_919)();
      if (contacted <= now && log("message_sent", direct, firstReply, "Sent a first reply with sizes and prices")) {
        lead.last_contacted_at = contacted.toISOString();
        move("contacted", new Date(clock + 60_000));
        if (random() < 0.35 + warmth * 0.6) log("message_opened", direct, later(0.5, 20), "Opened the first reply");
        if (random() < warmth * 0.7) log("link_clicked", direct, later(0.1, 2), "Opened the poster catalogue");
        if (random() < warmth * 0.7) log("site_visit", "website", later(1, 24), `Looked at ${interest.name} on the site`);
        if (random() < warmth * 1.05) {
          if (log("reply_received", direct, later(1, 20), "Replied with a question about delivery time")) {
            move("qualified", later(0.5, 6));
            if (is("qualified") && random() < warmth * 1.15) {
              if (log("quote_requested", direct, later(2, 30), `Asked for a quote: ${interest.name}`)) {
                const quoted = later(1, 12);
                if (log("message_sent", direct, quoted, "Sent a quote")) {
                  lead.last_contacted_at = quoted.toISOString();
                  move("proposal", new Date(clock + 60_000));
                  const closes = random();
                  if (is("proposal") && closes < 0.3 + warmth * 0.4) move("won", later(8, 72));
                  else if (is("proposal") && closes > 0.88) {
                    move("lost", later(24, 96));
                    if (why < 0.8) lead.lost_reason = why < 0.35 ? "price" : why < 0.55 ? "went_elsewhere" : "timing";
                  }
                }
              }
            }
          }
        } else if (age > 9 && random() < 0.5) {
          if (random() < 0.45 && log("opted_out", direct, later(24, 96), "Asked not to be contacted again")) lead.do_not_email = true;
          move("lost", later(24, 120));
          if (why < 0.7) lead.lost_reason = lead.do_not_email ? "other" : "no_reply";
        }
        if (random() < 0.12) log("note", null, later(1, 10), pick(["Prefers evenings", "Wants matte finish", "Comparing with another shop", "Needs it before the weekend"]));
      }
    }
    lead.buyer_type = buyerOf(lead.interest, lead.status, seeded(SEED + (n + 1) * 104_729)());
    data.leads.push(lead);
    const recorded = recordedScore(lead);
    if (recorded) data.lead_scores.push({ ...base(created), lead_id: leadId, ...recorded, reason: null, next_best_action: null, recorded: false });
  }
  random = seeded(SEED + 1);

  // A few follow-up sequences in flight for leads that went quiet after a quote or a reply.
  const quiet = data.leads.filter((l) => ["qualified", "proposal"].includes(l.status) && !l.do_not_email)
    .sort((a, b) => (a.last_contacted_at ?? "").localeCompare(b.last_contacted_at ?? "")).slice(0, 8);
  quiet.forEach((lead, i) => {
    const state = i < 3 ? "started" : i < 5 ? "scheduled" : "draft";
    const created = indiaTime(now, -2, 15, i * 4);
    const sequence = { ...base(created), lead_id: lead.id, campaign_id: lead.campaign_id, goal: "Get a reply", open_questions: [], status: state === "draft" ? "draft" as const : "active" as const };
    data.sequences.push(sequence);
    const first = lead.name.split(" ")[0];
    const product = lead.interest[0].toLowerCase() + lead.interest.slice(1);
    const steps = [
      `Hi ${first}, still thinking about the ${product}? Send the picture and we'll show you a free preview.`,
      `Hi ${first}, quick one: we can hold the price on your ${product} until the weekend. Want us to?`,
    ];
    steps.forEach((body, s) => {
      const channel = lead.email && s === 1 ? "email" as const : "whatsapp" as const;
      const sent = state === "started" && s === 0;
      // Two first messages are ready, so the demo shows what waits for the owner's click.
      const due = state === "scheduled" && s === 0;
      const at = (due ? new Date(now.getTime() - (i - 2) * 3_600_000) : indiaTime(now, (state === "started" ? -1 : 1) + s * 3, 18, i * 5)).toISOString();
      data.followup_messages.push({
        ...base(created), sequence_id: sequence.id, lead_id: lead.id, step: s + 1, channel,
        subject: channel === "email" ? `Your ${product}` : null, body, scheduled_at: at,
        status: sent ? "sent_mock" : state === "draft" ? "draft" : due ? "due" : "scheduled", channel_action: null, error: null, claimed_at: null, created_by: "demo", recorded: false, test_id: null, version: null,
      });
      if (!sent) return;
      lead.last_contacted_at = at;
      data.lead_activities.push({
        ...base(new Date(at)), lead_id: lead.id, type: "message_sent", channel, body: `Sent follow-up 1: ${body}`, detail: {}, is_demo: true, occurred_at: at,
      });
    });
  });

  // A test of the first hello, with every recent lead who was first written to on WhatsApp, split between two
  // versions. Whether each one replied comes from their own timeline above, so the rates add up to stored rows.
  const posting = random;
  random = seeded(SEED + 2); // Its own numbers, so the posts below stay as they were.
  const begun = indiaTime(now, -TEST_DAYS, 9);
  const test: MessageTest = {
    ...base(begun), goal: "Say hello and find out what they need", step: 1, channel: "whatsapp", subject_a: null, subject_b: null, ...HELLO,
    status: "running", winner: null, created_by: "demo", recorded: false,
  };
  data.message_tests.push(test);
  let first: Version = "a";
  let n = 0;
  for (const lead of data.leads) {
    const log = data.lead_activities.filter((a) => a.lead_id === lead.id);
    const hello = log.find((a) => a.type === "message_sent");
    if (!hello || hello.channel !== "whatsapp" || hello.occurred_at < test.created_at || data.sequences.some((s) => s.lead_id === lead.id)) continue;
    if (n % 2 === 0) first = random() < 0.5 ? "a" : "b";
    const version: Version = n++ % 2 === 0 ? first : first === "a" ? "b" : "a";
    const replied = log.some((a) => a.type === "reply_received" && a.occurred_at > hello.occurred_at);
    const body = fill(version === "a" ? test.body_a : test.body_b, lead);
    const sequence = { ...base(new Date(lead.created_at)), lead_id: lead.id, campaign_id: lead.campaign_id, goal: test.goal, open_questions: [], status: "completed" as const };
    data.sequences.push(sequence);
    data.followup_messages.push({
      ...base(new Date(lead.created_at)), sequence_id: sequence.id, lead_id: lead.id, step: 1, channel: "whatsapp", subject: null, body, scheduled_at: hello.occurred_at,
      status: replied ? "replied" : "sent_mock", channel_action: null, error: null, claimed_at: null, created_by: "demo", recorded: false, test_id: test.id, version,
    });
  }
  random = posting;

  // Posts: half already out with results, half planned. Evenings do better, so
  // the planner's "best time" calculation has a pattern to find.
  POSTS.forEach((post, i) => {
    const offset = -26 + i * 3;
    const hour = [19, 13, 20, 10, 18, 21][i % 6];
    const at = indiaTime(now, offset, hour, 30);
    const created = indiaTime(now, Math.min(offset - 3, -1), 12);
    const campaignId = post.campaign === null ? null : data.campaigns[post.campaign].id;
    const item = {
      ...base(created), campaign_id: campaignId, type: "social" as const, title: post.title, body: post.caption,
      status: "approved" as const, created_by: "demo" as const, recorded: false,
    };
    data.content_items.push(item);
    const platforms: Platform[] = i % 3 === 0 ? ["instagram", "facebook"] : i % 3 === 1 ? ["instagram"] : ["instagram", "linkedin"];
    platforms.forEach((platform) => {
      const posted = at <= now;
      const audience = { instagram: 1500, facebook: 520, linkedin: 340, x: 260 }[platform];
      const lift = hour >= 18 ? 1.45 : 0.8;
      const reached = Math.round(audience * lift * between(0.75, 1.25));
      const likes = Math.round(reached * between(0.04, 0.09));
      data.social_posts.push({
        ...base(created), content_item_id: item.id, campaign_id: campaignId, platform,
        caption: post.caption, hashtags: platform === "linkedin" ? post.hashtags.slice(0, 2) : post.hashtags,
        scheduled_at: at.toISOString(), time_reason: null, poster_brief: null,
        status: posted ? "posted_mock" : "scheduled",
        metrics: posted
          ? { reach: reached, likes, comments: Math.round(likes * between(0.05, 0.16)), clicks: Math.round(reached * between(0.008, 0.025)) }
          : {},
        created_by: "demo", recorded: false,
      });
    });
  });

  // The WhatsApp chats behind those timelines. Last, and with their own numbers, so nothing above moves.
  const logs = Map.groupBy(data.lead_activities, (a) => a.lead_id);
  const hellos = new Map(data.followup_messages.filter((m) => m.test_id).map((m) => [m.lead_id, m.body]));
  data.leads.forEach((lead, i) => {
    if (lead.name === SAMPLE_LEAD) return;
    random = seeded(SEED + (i + 1) * 15_485);
    const rows = chatFor(lead, logs.get(lead.id) ?? [], hellos.get(lead.id) ?? null, random, now);
    if (rows.length === 0) return;
    const talk = {
      ...base(new Date(rows[0].sent_at)), lead_id: lead.id, channel: "whatsapp" as const, title: lead.name,
      first_at: rows[0].sent_at, last_at: rows.at(-1)!.sent_at, last_in_at: rows.findLast((m) => m.direction === "in")?.sent_at ?? null,
      unread_since: rows.some((m) => m.direction === "in" && m.kind === "text") ? rows.at(-1)!.sent_at : null, read_until: null,
    };
    data.conversations.push(talk);
    data.messages.push(...rows.map((m, n) => ({ ...base(new Date(m.sent_at)), conversation_id: talk.id, import_id: null, ...m, original: null, time_known: true, dedupe_key: `demo-${n}` })));
  });

  // Last, so no id above changes. The answers are the ones the shop gives in the chats, and every
  // question that has none yet comes from a message a lead really sent there.
  data.business_facts = DEMO_ANSWERS.map((a) => ({
    ...base(start), ...a, normalized: normalizeQuestion(a.question, [IMPOSTER.name, ...IMPOSTER.products.map((p) => p.name)]), source: "owner" as const, evidence_message_id: null, status: "active" as const, updated_at: start.toISOString(),
  }));
  for (const talk of data.conversations) {
    for (const m of data.messages) {
      const open = m.conversation_id === talk.id && m.direction === "in" ? UNANSWERED.find((u) => u.asked.test(m.body)) : undefined;
      if (open) data.open_question_log.push({ ...base(new Date(m.sent_at)), lead_id: talk.lead_id, question: open.question, normalized: normalizeQuestion(open.question), answered_fact_id: null, asked_at: m.sent_at });
    }
  }

  // Quotes and orders, after everything else so no id above changes. Every lead that was sent a
  // quote has one, with the total the chat names. Orders follow the chat: the advance when the
  // customer says they paid, the rest when they say the parcel came.
  random = seeded(SEED + 7);
  const token = () => (uniqueIds ? Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url") : Array.from({ length: 22 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-"[Math.floor(random() * 64)]).join(""));
  const talks = new Map(data.conversations.map((c) => [c.lead_id, c.id]));
  const said = Map.groupBy(data.messages.filter((m) => m.direction === "in"), (m) => m.conversation_id);
  for (const lead of data.leads) {
    const log = logs.get(lead.id) ?? [];
    const sent = log.find((a) => a.type === "message_sent" && a.body === "Sent a quote");
    const product = products.find((p) => p.name === lead.interest);
    if (!sent || !product) continue;
    const { q } = wanted(lead, "english");
    const qty = lead.interest === "Bulk event posters" ? q / 50 : q;
    const items = [{ product_id: product.id ?? null, description: product.name, qty, unit_price: product.price, line_total: qty * product.price }];
    // The chat names one total. A higher list price becomes a discount, a lower one the cost of design and delivery.
    const gap = lead.est_value - items[0].line_total;
    if (gap > 0) items.push({ product_id: null, description: "Design and delivery", qty: 1, unit_price: gap, line_total: gap });
    const subtotal = items.reduce((t, i) => t + i.line_total, 0);
    const closed = log.findLast((a) => a.type === "status_changed" && (a.detail.to === "won" || a.detail.to === "lost"));
    const valid_until = indiaDay(new Date(Date.parse(sent.occurred_at) + 7 * DAY_MS));
    const opened = log.some((a) => a.type === "message_opened" && a.occurred_at > sent.occurred_at) || random() < 0.5;
    const status: QuoteStatus = closed ? (closed.detail.to === "won" ? "accepted" : "declined") : valid_until < indiaDay(now) ? "expired" : opened ? "viewed" : "sent";
    const quote = {
      ...base(new Date(sent.occurred_at)), lead_id: lead.id, token: token(), status, subtotal, discount: Math.max(0, -gap), total: lead.est_value, advance_pct: 50,
      valid_until, needed_by: null, notes: "", created_from_extraction: null, payment_link_id: null, payment_link_url: null, sent_at: sent.occurred_at,
      viewed_at: status === "sent" ? null : new Date(Date.parse(sent.occurred_at) + (1 + random() * 20) * 3_600_000).toISOString(),
      decided_at: closed?.occurred_at ?? null,
    };
    data.quotes.push(quote);
    data.quote_items.push(...items.map((item, position) => ({ ...base(new Date(sent.occurred_at)), quote_id: quote.id, position, ...item })));
    if (closed?.detail.to !== "won") continue;

    // Chats say when. Leads who wrote by email get the same rhythm.
    const after = (said.get(talks.get(lead.id) ?? "") ?? []).filter((m) => m.sent_at >= closed.occurred_at).map((m) => m.sent_at);
    const by = (minutes: number) => new Date(Date.parse(closed.occurred_at) + minutes * 60_000).toISOString();
    // The chat has the yes only when the quote went out on WhatsApp.
    const inChat = after[0] === closed.occurred_at;
    const paidAt = inChat ? after[1] : by(5 + random() * 40);
    const gotAt = inChat ? after[2] : by(4_300 + random() * 2_200);
    const advance = Math.round(lead.est_value / 2);
    const order = {
      ...base(new Date(closed.occurred_at)), lead_id: lead.id, quote_id: quote.id, total: lead.est_value, status: "confirmed" as OrderStatus, paid: 0,
      due_on: indiaDay(new Date(by(4 * 24 * 60))), delivered_on: null as string | null, updated_at: closed.occurred_at,
    };
    const event = (kind: "created" | "payment" | "status", at: string, note: string, amount: number | null = null) =>
      data.order_events.push({ ...base(new Date(at)), order_id: order.id, kind, amount, note, external_id: null, at });
    event("created", closed.occurred_at, inChat ? "Confirmed in the chat" : "Confirmed by phone");
    const happened = (at: string | undefined): at is string => Boolean(at && at <= now.toISOString());
    if (happened(paidAt)) {
      Object.assign(order, { paid: advance, status: "advance_paid", updated_at: paidAt });
      event("payment", paidAt, inChat ? "Advance by UPI, screenshot in the chat" : "Advance by UPI", advance);
      event("status", paidAt, "advance_paid");
      const started = new Date(Date.parse(paidAt) + 20 * 3_600_000).toISOString();
      if (happened(started)) {
        Object.assign(order, { status: "in_production", updated_at: started });
        event("status", started, "in_production");
      }
      if (happened(gotAt)) {
        Object.assign(order, { paid: order.total, status: "delivered", delivered_on: indiaDay(new Date(gotAt)), updated_at: gotAt });
        if (order.total > advance) event("payment", gotAt, "Paid on delivery", order.total - advance);
        event("status", gotAt, "delivered");
      }
    }
    data.orders.push(order);
  }

  lastYearsCustomers(data, now, base, seeded(SEED + 9), products, token);
  afterTheSale(data, now, base, seeded(SEED + 8), uniqueIds);
  return data;
}

/** What people bought for a festival, when it isn't obvious. Anything else is a framed poster, a common gift. */
const FESTIVAL_BUYS: Record<string, string> = { "republic-day": "Custom A2 poster", "independence-day": "Custom A2 poster", sankranti: "Photo wall set", diwali: "Photo wall set", christmas: "Photo wall set" };

/**
 * Customers from a year ago, who ordered around the festivals now three to six weeks away, so the
 * festival radar has last year's orders to count. They are added last, so no id above changes.
 */
function lastYearsCustomers(
  data: DemoData, now: Date, base: (at: Date) => { id: string; business_id: string; created_at: string }, random: () => number, products: Product[], token: () => string,
) {
  const { cards } = radarCards({ now, orders: [], reachable: () => false, since: null });
  const taken = new Set(data.leads.map((l) => l.name));
  const SOURCES: LeadSource[] = ["whatsapp", "instagram", "referral", "website"];
  let n = 0;
  for (const [i, card] of cards.filter((c) => c.last).slice(0, 2).entries()) {
    const product = products.find((p) => p.name === (FESTIVAL_BUYS[card.key] ?? "Framed poster")) ?? products[0];
    // As many asked around the festival and didn't buy, as in any busy week.
    const wins = i === 0 ? 4 : 3;
    for (let k = 0; k < wins * 2; k++, n++) {
      const buys = k < wins;
      let name = "";
      do name = `${FIRST_NAMES[Math.floor(random() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(random() * LAST_NAMES.length)]}`; while (taken.has(name));
      taken.add(name);
      // Somewhere in the ten days before the festival, or just after it.
      const day = new Date(Date.parse(`${card.last!.date}T00:00:00.000Z`) + Math.round(-8 + random() * 11) * DAY_MS);
      // As across the sample, buyers had a quick answer and the rest waited.
      const asked = new Date(day.getTime() + 4.5 * 3_600_000 - 2 * DAY_MS), quoted = new Date(asked.getTime() + (buys ? 0.5 : 7) * 3_600_000), won = new Date(day.getTime() + 6 * 3_600_000);
      const qty = product.name === "Bulk event posters" ? 1 + Math.floor(random() * 2) : 1 + Math.floor(random() * 3);
      const total = qty * product.price;
      const source = SOURCES[n % SOURCES.length];
      const lead: Lead = {
        id: base(asked).id, business_id: data.leads[0]?.business_id ?? base(asked).business_id, created_at: asked.toISOString(), campaign_id: null, name,
        email: null, phone: `+91 00000 ${String(70000 + n * 41).slice(-5)}`, instagram: null, source, origin: "form", status: buys ? "won" : "lost",
        interest: product.name, est_value: total, buyer_type: null, language: null, visits: null, time_on_site: null, pages_per_visit: null,
        do_not_email: false, last_contacted_at: quoted.toISOString(), converted_at: buys ? won.toISOString() : null, is_demo: true,
        referred_by: null, marketing_ok: buys && k !== 1, ...(!buys && { lost_reason: k % 2 ? "price" as const : "timing" as const }),
      };
      data.leads.push(lead);
      // No website data, so the model's score for their source applies, as recorded.
      const recorded = recordedScore(lead);
      if (recorded) data.lead_scores.push({ ...base(asked), lead_id: lead.id, ...recorded, reason: null, next_best_action: null, recorded: false });
      const log = (type: ActivityType, at: Date, body: string, detail = {}, channel: ActivityChannel | null = "whatsapp") =>
        data.lead_activities.push({ ...base(at), lead_id: lead.id, type, channel, body, detail, is_demo: true, occurred_at: at.toISOString() });
      log("created", asked, `Asked about: ${product.name} for ${card.name}`);
      log("message_sent", quoted, "Sent a quote");
      log("status_changed", won, `Moved from new to ${lead.status}`, { from: "new", to: lead.status }, null);
      const quote = {
        ...base(quoted), lead_id: lead.id, token: token(), status: (buys ? "accepted" : "declined") as QuoteStatus, subtotal: total, discount: 0, total, advance_pct: 50,
        valid_until: indiaDay(new Date(quoted.getTime() + 7 * DAY_MS)), needed_by: card.last!.date, notes: "", created_from_extraction: null, payment_link_id: null, payment_link_url: null,
        sent_at: quoted.toISOString(), viewed_at: new Date(quoted.getTime() + 3_600_000).toISOString(), decided_at: won.toISOString(),
      };
      data.quotes.push(quote);
      data.quote_items.push({ ...base(quoted), quote_id: quote.id, position: 0, product_id: product.id ?? null, description: product.name, qty, unit_price: product.price, line_total: total });
      if (!buys) continue;
      const got = new Date(won.getTime() + 3 * DAY_MS);
      const order = {
        ...base(won), lead_id: lead.id, quote_id: quote.id, total, status: "delivered" as OrderStatus, paid: total,
        due_on: indiaDay(got), delivered_on: indiaDay(got), updated_at: got.toISOString(),
      };
      data.orders.push(order);
      for (const [kind, at, note, amount] of [["created", won, "Confirmed in the chat", null], ["payment", won, "Advance by UPI", Math.round(total / 2)], ["status", won, "advance_paid", null], ["payment", got, "Paid on delivery", total - Math.round(total / 2)], ["status", got, "delivered", null]] as const) {
        data.order_events.push({ ...base(at), order_id: order.id, kind, amount, note, external_id: null, at: at.toISOString() });
      }
    }
  }
}

/**
 * Sample customers who came back, a referral chain, review requests and dates to remember,
 * so every group in Settings and every after-sale card on Today has something to show.
 * Lead rows keep their values, so recorded AI answers stay valid; only the two new columns are set.
 */
function afterTheSale(data: DemoData, now: Date, base: (at: Date) => { id: string; business_id: string; created_at: string }, random: () => number, uniqueIds: boolean) {
  const named = (name: string) => data.leads.find((l) => l.name === name);
  const hours = (iso: string, h: number) => new Date(Date.parse(iso) + h * 3_600_000).toISOString();
  const nowIso = now.toISOString();

  // Same again, by WhatsApp, at these ages in days. Two buyers ordered twice in a week and then went quiet.
  const REPEATS: [string, number[]][] = [["Shreya Nair", [13.2, 3.1]], ["Akash Menon", [5.4]], ["Farhan Patel", [8.2]], ["Naveen Nair", [20.1]], ["Sanjana Ghosh", [17.6]]];
  for (const [name, ages] of REPEATS) {
    const lead = named(name);
    const first = lead && data.orders.find((o) => o.lead_id === lead.id);
    if (!lead || !first) continue;
    for (const age of ages) {
      const at = new Date(now.getTime() - age * DAY_MS).toISOString();
      const order = {
        ...base(new Date(at)), lead_id: lead.id, quote_id: null, total: first.total, status: "confirmed" as OrderStatus, paid: 0,
        due_on: indiaDay(new Date(Date.parse(at) + 3 * DAY_MS)), delivered_on: null as string | null, updated_at: at,
      };
      const event = (kind: "created" | "payment" | "status", when: string, note: string, amount: number | null = null) =>
        data.order_events.push({ ...base(new Date(when)), order_id: order.id, kind, amount, note, external_id: null, at: when });
      event("created", at, "Ordered the same again on WhatsApp");
      const paid = hours(at, 1), made = hours(at, 20), got = hours(at, 50);
      Object.assign(order, { paid: order.total, status: "advance_paid", updated_at: paid });
      event("payment", paid, "Paid in full by UPI", order.total);
      event("status", paid, "advance_paid");
      if (made <= nowIso) { Object.assign(order, { status: "in_production", updated_at: made }); event("status", made, "in_production"); }
      if (got <= nowIso) { Object.assign(order, { status: "delivered", delivered_on: indiaDay(new Date(got)), updated_at: got }); event("status", got, "delivered"); }
      data.orders.push(order);
    }
  }

  // Who agreed to offers and reminders: the repeat buyers, and about a third of the rest who filled in the form.
  const agreed = new Set(["Shreya Nair", "Naveen Nair", "Sanjana Ghosh", "Farhan Patel"]);
  // Last year's customers already said.
  for (const lead of data.leads) lead.marketing_ok = Boolean(lead.marketing_ok) || agreed.has(lead.name) || (lead.origin === "landing_page" && random() < 0.35);

  // A referral chain: Shreya sent three people, and one of them sent another.
  const codes = new Map<string, string>();
  const code = (leadId: string) => {
    if (!codes.has(leadId)) {
      const drawn = Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(random() * 32)]).join("");
      // Codes are unique across every business, so a real account's copy gets its own. The draw above still
      // happens, so the rest of the sample comes out the same.
      const c = uniqueIds ? Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("") : drawn;
      const lead = data.leads.find((l) => l.id === leadId)!;
      data.referral_codes.push({ ...base(new Date(lead.created_at)), lead_id: leadId, code: c });
      codes.set(leadId, c);
    }
    return codes.get(leadId)!;
  };
  for (const [from, to] of [["Shreya Nair", "Dev Iyer"], ["Shreya Nair", "Bhavna Shah"], ["Shreya Nair", "Divya Singh"], ["Dev Iyer", "Pooja Verma"]]) {
    const a = named(from), b = named(to);
    if (!a || !b || b.created_at < a.created_at) continue;
    code(a.id);
    b.referred_by = a.id;
  }

  // Reviews: older deliveries were asked for one, and about half said they left it. Recent ones are still to ask.
  const today = indiaDay(now);
  for (const order of data.orders.filter((o) => o.status === "delivered" && o.delivered_on && o.delivered_on <= addDay(today, -8))) {
    if (random() < 0.4) continue;
    const asked = hours(`${order.delivered_on!}T05:00:00.000Z`, 24 * 2 + 6);
    data.review_requests.push({ ...base(new Date(asked)), lead_id: order.lead_id, order_id: order.id, asked_at: asked, said_done_at: random() < 0.5 ? hours(asked, 30) : null });
  }

  // Dates to remember. Each falls a set number of days ahead, so Today always has one inside three weeks.
  const DATES: [string, string, number][] = [["Shreya Nair", "Daughter's birthday", 12], ["Akash Menon", "Wedding anniversary", 17], ["Naveen Nair", "Shop anniversary", 34]];
  for (const [name, what, ahead] of DATES) {
    const lead = named(name);
    if (!lead) continue;
    const next = addDay(today, ahead);
    data.occasions.push({ ...base(new Date(lead.created_at)), lead_id: lead.id, name: what, date: `${Number(next.slice(0, 4)) - 8}${next.slice(4)}`, recurring: true, source: "owner", created_from_extraction: null });
  }
}

const addDay = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00.000Z`) + n * DAY_MS).toISOString().slice(0, 10);
