import { z } from "zod";
import { segmentContext } from "./after-sale";
import { DEFAULT_SCORING_RULES } from "@/lib/data/generator";
import type { Db } from "@/lib/data/provider";
import { CUSTOMER_GROUPS, LEAD_SOURCES, LEAD_STATUSES, type Business, type Segment } from "@/lib/data/types";
import { Refused } from "@/lib/errors";
import { forgetExplanations, listLeads } from "./leads";

// --- Engagement points ----------------------------------------------------

/** What earns points, strongest first. */
export const SCORED_EVENTS = DEFAULT_SCORING_RULES.map((r) => r.event_type).reverse() as [string, ...string[]];
const whole = (what: string, min: number, max: number) => z.number(`Enter ${what}`).int(`${what[0].toUpperCase()}${what.slice(1)} must be a whole number`).min(min, `${what[0].toUpperCase()}${what.slice(1)} must be ${min} or more`).max(max, `${what[0].toUpperCase()}${what.slice(1)} must be ${max} or less`);
export const rulesSchema = z.object({
  rules: z.array(z.object({
    event_type: z.enum(SCORED_EVENTS),
    active: z.boolean(),
    points: whole("points", 1, 100),
    half_life_days: whole("the number of days", 1, 365),
    daily_cap: whole("the daily limit", 1, 100).nullable(),
  })).min(1).refine((rules) => new Set(rules.map((r) => r.event_type)).size === rules.length, "Each kind of activity can have one rule"),
});
export type RuleInput = z.output<typeof rulesSchema>["rules"][number];

export async function listRules(db: Db): Promise<RuleInput[]> {
  const saved = new Map((await db.list("scoring_rules")).map((r) => [r.event_type as string, r]));
  return SCORED_EVENTS.map((event_type) => {
    const r = saved.get(event_type);
    // A missing rule gives no points, which is the same as one that is switched off.
    const { points, daily_cap } = DEFAULT_SCORING_RULES.find((d) => d.event_type === event_type)!;
    return r ? { event_type, active: r.active, points: r.points, half_life_days: r.half_life_days, daily_cap: r.daily_cap } : { event_type, active: false, points, daily_cap, half_life_days: 14 };
  });
}

/** Saves the points and says how many open leads moved between hot, warm and cold because of it. */
export async function saveRules(db: Db, { rules }: z.output<typeof rulesSchema>, now = new Date()) {
  const [before, saved, existing] = await Promise.all([listLeads(db, now), listRules(db), db.list("scoring_rules")]);
  const changed = rules.filter((r) => JSON.stringify({ ...saved.find((s) => s.event_type === r.event_type) }) !== JSON.stringify({ event_type: r.event_type, active: r.active, points: r.points, half_life_days: r.half_life_days, daily_cap: r.daily_cap }));
  for (const { event_type, ...rule } of changed) {
    const row = existing.find((r) => r.event_type === event_type);
    if (row) await db.update("scoring_rules", row.id, rule);
    else await db.insert("scoring_rules", [{ event_type: event_type as (typeof existing)[number]["event_type"], ...rule }]);
  }
  if (changed.length === 0) return { changed: 0, moved: 0 };
  await forgetExplanations(db);
  const band = new Map(before.map((l) => [l.id, l.band]));
  const after = await listLeads(db, now);
  return { changed: changed.length, moved: after.filter((l) => l.status !== "won" && l.status !== "lost" && band.get(l.id) !== l.band).length };
}

// --- Groups of leads ------------------------------------------------------

export const segmentSchema = z.object({
  name: z.string().trim().min(1, "Name the group").max(80, "Keep the name under 80 characters"),
  filter: z.object({
    status: z.array(z.enum(LEAD_STATUSES)).default([]),
    source: z.array(z.enum(LEAD_SOURCES)).default([]),
    interest: z.string().trim().max(200).nullable().default(null),
    group: z.array(z.enum(CUSTOMER_GROUPS)).default([]),
  }),
});

const toRow = ({ name, filter: { status, source, interest, group } }: z.output<typeof segmentSchema>): Pick<Segment, "name" | "filter"> => ({
  // Every stage ticked means the same as none: anyone. Every customer group ticked still means customers only.
  name, filter: { ...(status.length > 0 && status.length < LEAD_STATUSES.length && { status }), ...(source.length > 0 && source.length < LEAD_SOURCES.length && { source }), ...(interest && { interest }), ...(group.length > 0 && { group }) },
});

async function unused(db: Db, name: string, id?: string) {
  if ((await db.list("segments")).some((s) => s.id !== id && s.name.toLowerCase() === name.toLowerCase())) throw new Refused("Another group already has this name.");
}

export async function createSegment(db: Db, input: z.output<typeof segmentSchema>) {
  await unused(db, input.name);
  return (await db.insert("segments", [toRow(input)]))[0];
}

export async function editSegment(db: Db, id: string, input: z.output<typeof segmentSchema>) {
  const before = await db.get("segments", id);
  if (!before) return null;
  await unused(db, input.name, id);
  // The form doesn't show the radar's order window and consent rule, so editing keeps them.
  const row = toRow(input);
  const { bought, reachable } = before.filter;
  return db.update("segments", id, { ...row, filter: { ...row.filter, ...(bought && { bought }), ...(reachable && { reachable }) } });
}

/** Campaigns made for this group stay. They only lose the link to it. */
export async function deleteSegment(db: Db, id: string) {
  if (!(await db.get("segments", id))) return null;
  if ((await db.list("campaign_runs", { eq: { segment_id: id, status: "running" }, limit: 1 })).length > 0) throw new Refused("A campaign is being built for this group. Finish that one first.");
  await db.remove("segments", id);
  return { deleted: true };
}

/** How many leads share each mix of stage, source and product, so the page can count a group while it is being edited. */
export async function leadMix(db: Db, business: Business, now = new Date()) {
  const [leads, { groups }] = await Promise.all([db.list("leads"), segmentContext(db, now)]);
  const mix = [...Map.groupBy(leads, (l) => [l.status, l.source, l.interest, groups.get(l.id) ?? ""].join("\n")).values()].map((same) => ({
    status: same[0].status, source: same[0].source, interest: same[0].interest, group: groups.get(same[0].id) ?? null, count: same.length,
  }));
  const products = [...new Set([...business.products.map((p) => p.name), ...leads.map((l) => l.interest).filter(Boolean)])].slice(0, 40);
  return { mix, products };
}
