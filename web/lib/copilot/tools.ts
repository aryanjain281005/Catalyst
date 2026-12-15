import { z } from "zod";
import type { Db } from "@/lib/data/provider";
import { LEAD_SOURCES, LEAD_STATUSES, PLATFORMS, type Business } from "@/lib/data/types";
import { Refused } from "@/lib/errors";
import { ago, label, money, shortName, when } from "@/lib/format";
import { providerSchema } from "@/lib/llm/json";
import { numbers } from "@/lib/llm/numbers";
import type { Provider, ToolSpec } from "@/lib/llm/providers";
import { factLines, getAnalytics, TOPICS, type Analytics, type Topic } from "@/lib/services/analytics";
import { inSegment, listSegments, startRunSchema } from "@/lib/services/campaigns";
import { CHANNELS, draftFollowups, leadFollowups, quietLeads, type SequenceView } from "@/lib/services/followups";
import { findLeaks, METRICS, shopRows, type MetricName } from "@/lib/services/leaks";
import { getLead, leadFacts, listLeads, type ScoredLead } from "@/lib/services/leads";
import { MIN_N, type Metric, type Row } from "@/lib/metrics";

// --- Cards: what the person sees for a tool result ------------------------

export type LeadCard = Pick<ScoredLead, "id" | "name" | "interest" | "status" | "priority" | "fit" | "engagement" | "band" | "est_value" | "last_contacted_at">;
export type Proposal = z.input<typeof startRunSchema>;
/** As stored. Follow-ups and campaigns are looked up again when shown, so an old chat never offers a stale button. */
export type StoredCard =
  | { type: "leads"; total: number; leads: LeadCard[] }
  | { type: "numbers"; title: string; rows: { name: string; value: string; note: string }[]; href: string }
  | { type: "followups"; ids: string[] }
  | { type: "campaign"; proposal: Proposal; group: string; count: number };
export type Card =
  | Extract<StoredCard, { type: "leads" | "numbers" }>
  | { type: "followups"; sequences: SequenceView[] }
  | (Extract<StoredCard, { type: "campaign" }> & { run_id: string | null });

export async function showCard(db: Db, business: Business, card: StoredCard, since: string): Promise<Card> {
  if (card.type === "followups") {
    const found = await Promise.all(card.ids.map(async (id) => {
      const sequence = await db.get("sequences", id);
      const lead = sequence && (await db.get("leads", sequence.lead_id));
      return lead ? (await leadFollowups(db, business, lead)).filter((s) => s.id === id) : [];
    }));
    return { type: "followups", sequences: found.flat() };
  }
  if (card.type === "campaign") {
    const runs = await db.list("campaign_runs", { gte: { created_at: since }, order: { by: "created_at" } });
    return { ...card, run_id: runs.find((r) => r.input.goal === card.proposal.goal)?.id ?? null };
  }
  return card;
}

// --- Tools ----------------------------------------------------------------

/** `said` is what the owner typed, to tell their own figures from ones the model made up. */
type Context = { db: Db; business: Business; now: Date; said: string; providers?: Provider[] };
/** `tell` is what the model reads. `card` is what the person sees. They differ on purpose: the model gets no surnames or contact details. */
type Result = { tell: unknown; card?: StoredCard };
type Tool<S extends z.ZodType = z.ZodType> = { description: string; schema: S; label: (args: z.output<S>) => string; run: (context: Context, args: z.output<S>) => Promise<Result> };
const tool = <S extends z.ZodType>(t: Tool<S>) => t as unknown as Tool;

/** Short ids cost fewer tokens than full ones, and are still unique within a business. */
export const ref = (id: string) => id.slice(0, 8);
const refSchema = z.string().regex(/^[0-9a-f]{8}/i, "Use an id exactly as another tool gave it");
const byRef = <T extends { id: string }>(rows: T[], wanted: string) => rows.find((r) => r.id.startsWith(wanted.slice(0, 8).toLowerCase()));

const toCard = ({ id, name, interest, status, priority, fit, engagement, band, est_value, last_contacted_at }: ScoredLead): LeadCard =>
  ({ id, name, interest, status, priority, fit, engagement, band, est_value, last_contacted_at });
const forModel = (l: ScoredLead, now: Date) => ({
  id: ref(l.id), name: shortName(l.name), stage: l.status, wants: l.interest, value: money(l.est_value), source: label(l.source),
  priority: l.priority, band: l.band, last_contacted: l.last_contacted_at ? ago(l.last_contacted_at, now) : "never",
});

function numbersCard(show: Topic, a: Analytics): StoredCard {
  const card = (title: string, rows: [string, string | number, string][], href = "/dashboard"): StoredCard =>
    ({ type: "numbers", title, href, rows: rows.map(([name, value, note]) => ({ name, value: String(value), note })) });
  const before = (n: string | number) => `${n} the week before`;
  switch (show) {
    case "week": return card("The last 7 days", [
      ["New leads", a.week.leads.now, before(a.week.leads.before)], ["Replies", a.week.replies.now, before(a.week.replies.before)],
      ["Orders", a.week.orders.now, before(a.week.orders.before)], ["Revenue", money(a.week.revenue.now), before(money(a.week.revenue.before))],
    ]);
    case "funnel": return card("How far leads get", a.funnel.map((s) => [label(s.stage), s.count, s.fromPrevious === null ? "arrived" : `${s.fromPrevious}% went on`]));
    case "sources": return card("Where leads come from", a.sources.map((s) => [label(s.source), `${s.leads} leads`, `${s.orders} ordered, ${money(s.revenue)}`]));
    case "scores": return card("Open leads by priority", a.bands.map((b) => [label(b.band), `${b.count} leads`, `worth ${money(b.value)}`]), "/leads");
    case "campaigns": return card("Campaign results", a.campaigns.map((c) => [c.name, `${c.revenue >= c.spend ? "+" : "−"}${money(Math.abs(c.revenue - c.spend))}`, `${money(c.spend)} spent, ${c.orders} orders`]), "/campaigns");
    case "social": return card("Average reach per post", a.platforms.map((p) => [label(p.platform), p.reach.toLocaleString("en-IN"), `over ${p.posts} posts`]), "/calendar");
    case "followups": return card("Follow-ups", [
      ["Waiting for approval", a.followups.toApprove, "drafts"], ["Scheduled", a.followups.scheduled, "messages"],
      ["Sent in demo", a.followups.sent, `${a.followups.replied} got a reply`], ["Gone quiet", a.followups.quiet, "leads without a plan"],
    ], "/followups");
  }
}

const METRIC_NAMES = Object.keys(METRICS) as [MetricName, ...MetricName[]];
const METRIC_TITLES: Record<MetricName, string> = {
  conversion_by_source: "Orders by lead source", response_time: "Orders by first-reply time", quote_win_rate: "Quotes accepted, by price",
  unfollowed_quotes: "Quotes not followed up", lost_reasons: "Why leads were lost", repeat_rate: "Customers who ordered again",
  revenue_by_occasion: "Orders around festivals", cost_per_order: "Campaign spend per order",
};
const RUPEE_METRICS: MetricName[] = ["unfollowed_quotes", "lost_reasons", "revenue_by_occasion", "cost_per_order"];
const pct = (r: number) => `${Math.round(r * 100)}%`;
/** One line per row. A rate from fewer than ten cases is not given, so there is nothing to quote. */
const rowFact = (name: MetricName, r: Row) => {
  const key = name === "conversion_by_source" ? label(r.key) : name === "lost_reasons" ? r.key.replace("_", " ") : r.key;
  if (name === "cost_per_order") return `${key}: ${money(r.rupees!)} spent, ${r.n} orders${r.rate === null ? "" : `, ${money(r.rate)} per order`}`;
  if (name === "revenue_by_occasion") return `${key}: ${r.n} orders, ${money(r.rupees!)}`;
  const share = r.rate === null ? `not enough data for a rate (fewer than ${MIN_N})` : pct(r.rate);
  return `${key}: ${r.hits} of ${r.n}, ${share}${r.rupees !== undefined ? `, ${money(r.rupees)}` : ""}`;
};
const metricTell = (name: MetricName, m: Metric) => ({
  metric: METRIC_TITLES[name], definition: m.definition, cases: m.n,
  value: m.value === null ? "not enough data" : RUPEE_METRICS.includes(name) ? money(m.value) : pct(m.value),
  rows: m.breakdown.map((r) => rowFact(name, r)),
});

export const TOOLS: Record<string, Tool> = {
  search_leads: tool({
    description: "Find leads by any mix of filters. Returns the total and the best matches. Only open leads, unless you name stages or search by text. needs_followup means open, quiet for 3 days and with no follow-up planned.",
    schema: z.object({
      text: z.string().max(80).optional().describe("Part of a name or product"),
      stages: z.array(z.enum(LEAD_STATUSES)).optional(),
      source: z.enum(LEAD_SOURCES).optional(),
      band: z.enum(["hot", "warm", "cold"]).optional(),
      needs_followup: z.boolean().optional(),
      sort: z.enum(["priority", "value", "newest", "longest_quiet"]).optional().describe("Leave out for priority, which is right for who to contact first"),
      limit: z.number().int().min(1).max(10).optional().describe("Default: 5"),
    }),
    label: (a) => (a.text ? `Looking for "${a.text}"` : a.needs_followup ? "Finding quiet leads" : "Searching leads"),
    async run({ db, now }, { text, stages, source, band, needs_followup, sort = "priority", limit = 5 }) {
      const leads = await listLeads(db, now);
      const pool = needs_followup
        ? quietLeads(leads, await db.list("sequences"), now)
        : leads;
      const words = text?.toLowerCase().replace(/\.$/, "").trim();
      const found = pool.filter((l) => (!words || `${l.name} ${l.interest}`.toLowerCase().includes(words))
        && (stages?.length ? stages.includes(l.status) : words || (l.status !== "won" && l.status !== "lost")) && (!source || l.source === source) && (!band || l.band === band));
      if (sort === "value") found.sort((a, b) => b.est_value - a.est_value);
      if (sort === "newest") found.sort((a, b) => b.created_at.localeCompare(a.created_at));
      if (sort === "longest_quiet") found.sort((a, b) => (a.last_contacted_at ?? "").localeCompare(b.last_contacted_at ?? ""));
      const shown = found.slice(0, limit);
      return {
        tell: { total: found.length, shown: shown.map((l) => forModel(l, now)) },
        card: shown.length ? { type: "leads", total: found.length, leads: shown.map(toCard) } : undefined,
      };
    },
  }),
  get_lead: tool({
    description: "Everything known about one lead: scores and why, recent activity, how to reach them, and their follow-ups.",
    schema: z.object({ lead_id: refSchema }),
    label: () => "Reading the lead's history",
    async run({ db, business, now }, { lead_id }) {
      const lead = byRef(await db.list("leads"), lead_id);
      const detail = lead && (await getLead(db, lead.id, now));
      if (!detail) throw new Refused("There is no lead with that id. Search for the lead first.");
      const followups = (await leadFollowups(db, business, detail.lead)).map((s) => ({
        id: ref(s.id), goal: s.goal, status: s.status,
        messages: s.messages.map((m) => `${m.channel}, ${m.status}${m.scheduled_at ? `, ${when(m.scheduled_at)}` : ""}`),
      }));
      return { tell: { id: ref(detail.lead.id), ...leadFacts(detail, now), followups }, card: { type: "leads", total: 1, leads: [toCard(detail.lead)] } };
    },
  }),
  get_analytics: tool({
    description: "Business results for one topic: this week against last, the funnel, lead sources, scores, campaign profit, social reach, or follow-ups. Always use this for questions about numbers or performance. Call it again for another topic.",
    schema: z.object({ topic: z.enum(TOPICS) }),
    label: (a) => ({ week: "Reading this week's results", funnel: "Reading the funnel", sources: "Comparing lead sources", scores: "Reading lead scores", campaigns: "Comparing campaigns", social: "Reading post results", followups: "Reading follow-up results" })[a.topic],
    async run({ db, now }, { topic }) {
      const analytics = await getAnalytics(db, now);
      return { tell: { facts: factLines(analytics)[topic].map((f) => f.fact) }, card: numbersCard(topic, analytics) };
    },
  }),
  find_leaks: tool({
    description: "Where the business loses the most money: up to five leaks in rupees, each with its definition, how many cases it rests on, the biggest rows behind it and one fix. Use for questions about losing money or what to fix.",
    schema: z.object({}),
    label: () => "Looking for money being lost",
    async run({ db, now }) {
      const leaks = findLeaks(await shopRows(db, now));
      return {
        tell: leaks.length ? leaks.map((l) => ({ leak: l.title, rupees: money(l.rupees), definition: l.definition, cases: l.n, biggest: l.rows.slice(0, 3).map((r) => `${shortName(r.name)}: ${money(r.rupees)}, ${r.note}`), fix: l.fix.label }))
          : { leaks: "None found in the records." },
        card: { type: "numbers", title: "Where money is being lost", href: "/insights/leaks", rows: leaks.map((l) => ({ name: l.title, value: money(l.rupees), note: l.fix.label })) },
      };
    },
  }),
  get_metric: tool({
    description: `One measured number with its definition, the cases behind it and a breakdown. Names: ${METRIC_NAMES.join(", ")}. response_time compares how often leads bought by how fast they got a first reply. Rates from fewer than ${MIN_N} cases are not given.`,
    schema: z.object({ name: z.enum(METRIC_NAMES) }),
    label: (a) => `Reading ${METRIC_TITLES[a.name].toLowerCase()}`,
    async run({ db, now }, { name }) {
      const m = METRICS[name](await shopRows(db, now));
      const tell = metricTell(name, m);
      return { tell, card: { type: "numbers", title: tell.metric, href: "/insights/leaks", rows: m.breakdown.slice(0, 6).map((r) => { const [k, ...rest] = rowFact(name, r).split(": "); return { name: k, value: rest.join(": ").split(", ")[0], note: rest.join(": ").split(", ").slice(1).join(", ") }; }) } };
    },
  }),
  draft_followups: tool({
    description: "Write follow-up messages for 1 to 3 leads. Only when the owner asks for messages or follow-ups. They are saved as drafts and shown to the owner, who approves them. Nothing is sent.",
    schema: z.object({
      lead_ids: z.array(refSchema).min(1).max(3),
      goal: z.string().min(1).max(200).describe("What the messages should achieve, such as: Get a decision on the quote"),
      count: z.number().int().min(1).max(4).optional().describe("Messages per lead. Default: 2"),
      channels: z.array(z.enum(CHANNELS)).optional().describe("Default: WhatsApp and email"),
      replace_draft: z.boolean().optional().describe("Only when the owner asked to replace an existing draft"),
    }),
    label: (a) => (a.lead_ids.length === 1 ? "Writing follow-ups" : `Writing follow-ups for ${a.lead_ids.length} leads`),
    async run({ db, business, now, providers }, { lead_ids, goal, count = 2, channels, replace_draft }) {
      const leads = await db.list("leads");
      const results = await Promise.all([...new Set(lead_ids.map((r) => r.slice(0, 8)))].map(async (id) => {
        const lead = byRef(leads, id);
        if (!lead) return { lead: id, error: "There is no lead with that id." };
        const name = shortName(lead.name);
        try {
          const [draft] = await db.list("sequences", { eq: { lead_id: lead.id, status: "draft" } });
          if (draft && !replace_draft) return { lead: name, unchanged: "Already had a draft, so nothing was written or changed. Ask the owner whether to replace it.", sequence: draft.id };
          const sequence = await draftFollowups(db, business, { lead_id: lead.id, goal, count, channels: channels?.length ? channels : ["whatsapp", "email"] }, now, providers);
          return { lead: name, drafted: count, ...(sequence!.open_questions.length > 0 && { owner_must_answer_first: sequence!.open_questions }), sequence: sequence!.id };
        } catch (error) {
          return { lead: name, error: explain(error) };
        }
      }));
      const ids = results.flatMap((r) => (r.sequence ? [r.sequence] : []));
      return {
        tell: {
          results: results.map(({ sequence, ...r }) => ({ ...r, ...(sequence && { followup_id: ref(sequence) }) })),
          status: "Drafts only. Nothing is scheduled until the owner approves it on the card.",
        },
        card: ids.length ? { type: "followups", ids } : undefined,
      };
    },
  }),
  schedule_followups: tool({
    description: "Show follow-up drafts with an approve button. You can't schedule anything yourself: only the owner's click does that. Leave followup_ids out to show every waiting draft.",
    schema: z.object({ followup_ids: z.array(refSchema).max(10).optional() }),
    label: () => "Getting drafts ready to approve",
    async run({ db }, { followup_ids }) {
      const drafts = await db.list("sequences", { eq: { status: "draft" }, order: { by: "created_at", ascending: false } });
      const chosen = followup_ids?.length ? followup_ids.flatMap((r) => byRef(drafts, r) ?? []) : drafts.slice(0, 10);
      if (chosen.length === 0) throw new Refused("No drafts are waiting for approval. Write some first.");
      return {
        tell: { waiting_for_approval: chosen.length, status: "Not scheduled yet. Tell the owner to press Approve and schedule on the card." },
        card: { type: "followups", ids: chosen.map((s) => s.id) },
      };
    },
  }),
  create_campaign: tool({
    description: "Prepare a campaign for a group of leads. Shows the owner a plan with a button that starts the campaign agents. Use an existing group's id, or describe a new group.",
    schema: z.object({
      goal: z.string().min(5).max(300).describe("What the campaign should achieve, in the owner's words"),
      group_id: refSchema.optional(),
      new_group: z.object({
        name: z.string().min(1).max(80),
        stage: z.enum(LEAD_STATUSES).optional(), source: z.enum(LEAD_SOURCES).optional(),
        product: z.string().max(200).optional().describe("Exact product name"),
      }).optional().describe("Add a stage or source only if the owner named one. A product alone is often enough."),
      budget: z.number().min(0).max(1e7).optional().describe("Rupees. Only if the owner named one."),
      days: z.number().int().min(3).max(60).optional().describe("Only if the owner named a length"),
      platforms: z.array(z.enum(PLATFORMS)).optional(),
    }),
    label: () => "Preparing a campaign",
    async run({ db, said }, { goal, group_id, new_group, budget: asked, days: length, platforms }) {
      // Figures the owner never mentioned are the model's invention, so the defaults on the card apply instead.
      const typed = (n: number | undefined) => (n !== undefined && numbers(said).includes(n) ? n : undefined);
      const budget = typed(asked);
      const days = typed(length) ?? 14;
      const [segments, leads] = await Promise.all([listSegments(db), db.list("leads")]);
      const segment = group_id ? byRef(segments, group_id) : undefined;
      if (group_id && !segment) throw new Refused("There is no group with that id.");
      if (!segment && !new_group) throw new Refused("Say which group of leads the campaign is for.");
      const filter = { status: new_group?.stage ?? null, source: new_group?.source ?? null, interest: new_group?.product ?? null };
      const count = segment?.count ?? leads.filter((l) => inSegment(l, {
        ...(filter.status && { status: [filter.status] }), ...(filter.source && { source: [filter.source] }), ...(filter.interest && { interest: filter.interest }),
      })).length;
      if (count === 0) throw new Refused("No leads match that group. Choose a wider one.");
      const proposal: Proposal = {
        goal, segment_id: segment?.id ?? null, new_segment: segment ? null : { name: new_group!.name, ...filter },
        budget: budget ?? 5000, days, platforms: platforms?.length ? platforms : ["instagram", "linkedin"],
      };
      return {
        tell: { group: segment?.name ?? new_group!.name, leads: count, budget: money(Number(proposal.budget)), budget_is_a_default: budget === undefined, days, status: "Not started. The owner must press Build campaign on the card." },
        card: { type: "campaign", proposal, group: segment?.name ?? new_group!.name, count },
      };
    },
  }),
};

export const TOOL_SPECS: ToolSpec[] = Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, parameters: providerSchema(t.schema) }));

const explain = (error: unknown) => {
  if (error instanceof z.ZodError) return `Those inputs don't work: ${error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`;
  if (error instanceof Refused) return error.message;
  console.error(error);
  return "That didn't work this time.";
};

/** Runs one tool. A failure becomes something the model can read and react to, so the chat carries on. */
export async function runTool(context: Context, name: string, args: Record<string, unknown>): Promise<Result & { ok: boolean }> {
  try {
    const found = Object.hasOwn(TOOLS, name) ? TOOLS[name] : null;
    if (!found) throw new Refused(`There is no tool called ${name}.`);
    // Some models send null for things they leave out.
    const given = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null));
    return { ok: true, ...(await found.run(context, found.schema.parse(given))) };
  } catch (error) {
    return { ok: false, tell: { error: explain(error) } };
  }
}

export function toolLabel(name: string, args: Record<string, unknown>) {
  try {
    return TOOLS[name].label(args);
  } catch {
    return "Working";
  }
}
