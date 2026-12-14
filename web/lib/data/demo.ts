import { engagement } from "@/lib/scoring";
import { phoneKey } from "@/lib/phone";
import { generateDemoData, IMPOSTER } from "./generator";
import type { BusinessStore, Db, Query } from "./provider";
import { INSERT_ORDER, type Business, type DemoData, type TableName, type Tables } from "./types";

type Store = { business: Business; data: DemoData };

/** What the database fills in by itself, for rows created while in demo mode. */
const DEFAULTS: { [T in TableName]: () => Partial<Tables[T]> } = {
  segments: () => ({ filter: {} }),
  campaigns: () => ({ code: crypto.randomUUID().slice(0, 6).toUpperCase(), segment_id: null, goal: "", brief: {}, budget: 0, starts_on: null, ends_on: null, status: "draft", created_by: "user" }),
  campaign_runs: () => ({ segment_id: null, campaign_id: null, status: "running", current_step: "supervisor", revision_count: 0 }),
  campaign_metrics: () => ({ impressions: 0, clicks: 0, spend: 0 }),
  leads: () => ({
    campaign_id: null, email: null, phone: null, instagram: null, source: "website", origin: "form", status: "new",
    interest: "", est_value: 0, buyer_type: null, language: null, visits: null, time_on_site: null, pages_per_visit: null, do_not_email: false,
    last_contacted_at: null, converted_at: null, is_demo: false,
  }),
  lead_scores: () => ({ basis: "website_and_source", contributions: [], reason: null, next_best_action: null, recorded: false }),
  fit_models: () => ({}),
  insights: () => ({ recorded: false }),
  copilot_messages: () => ({ content: "", tool_calls: [], recorded: false }),
  ai_generations: () => ({ rejections: [], caught: 0, run_id: null, agent: null, output: null, attempts: 1, latency_ms: 0 }),
  scoring_rules: () => ({ daily_cap: null, half_life_days: 14, active: true }),
  lead_activities: () => ({ channel: null, body: "", detail: {}, is_demo: false, occurred_at: new Date().toISOString() }),
  sequences: () => ({ open_questions: [], campaign_id: null, goal: "", status: "draft" }),
  message_tests: () => ({ subject_a: null, subject_b: null, status: "running", winner: null, created_by: "user", recorded: false }),
  followup_messages: () => ({ test_id: null, version: null, channel_action: null, error: null, claimed_at: null, subject: null, scheduled_at: null, status: "draft", created_by: "user", recorded: false }),
  content_items: () => ({ campaign_id: null, body: "", status: "draft", created_by: "user", recorded: false }),
  social_posts: () => ({
    content_item_id: null, campaign_id: null, hashtags: [], scheduled_at: null, time_reason: null, poster_brief: null,
    status: "draft", metrics: {}, created_by: "user", recorded: false,
  }),
};

/** Columns the database works out from others. */
function complete<T extends TableName>(table: T, row: Tables[T]) {
  if (table === "leads") (row as Tables["leads"]).phone_key = phoneKey((row as Tables["leads"]).phone);
  return row;
}

export function createDemoStore(now = new Date()): Store {
  const id = "00000000-0000-4000-8000-000000000001";
  const data = generateDemoData({ businessId: id, now });
  for (const lead of data.leads) complete("leads", lead);
  return {
    business: { ...structuredClone(IMPOSTER), public_slug: "imposter", id, created_at: now.toISOString() },
    data,
  };
}

// Kept on globalThis so edits survive hot reloads. Restarting the app resets it,
// and so does adding a table while the app is running.
const globals = globalThis as { catalystDemo?: Store };
export function demoStore() {
  const current = globals.catalystDemo;
  if (current && INSERT_ORDER.every((table) => table in current.data)) return current;
  return (globals.catalystDemo = createDemoStore());
}

export function demoBusinessStore(store: Store): BusinessStore {
  return {
    find: async () => structuredClone(store.business),
    async save(input) {
      Object.assign(store.business, structuredClone(input));
      return structuredClone(store.business);
    },
    async remove() {
      throw new Error("The demo business cannot be deleted. Restart the app to reset it.");
    },
    db: () => demoDb(store),
  };
}

/** What the database does to rows that point at a removed one, see the foreign keys in supabase/schemas/01_tables.sql. */
const ON_REMOVE: { [T in TableName]?: { gone?: TableName[]; emptied?: TableName[]; key: string } } = {
  leads: { key: "lead_id", gone: ["lead_scores", "lead_activities", "sequences", "followup_messages"] },
  sequences: { key: "sequence_id", gone: ["followup_messages"] },
  message_tests: { key: "test_id", emptied: ["followup_messages"] },
  campaigns: { key: "campaign_id", gone: ["campaign_metrics"], emptied: ["campaign_runs", "leads", "sequences", "content_items", "social_posts"] },
  content_items: { key: "content_item_id", emptied: ["social_posts"] },
  segments: { key: "segment_id", emptied: ["campaigns", "campaign_runs"] },
  campaign_runs: { key: "run_id", emptied: ["ai_generations"] },
};

function demoDb({ business, data }: Store): Db {
  const rowsOf = <T extends TableName>(table: T) => data[table] as Tables[T][];
  const find = <T extends TableName>(table: T, id: string) => rowsOf(table).find((r) => r.id === id);
  return {
    async leadStats(now) {
      const activities = Map.groupBy(data.lead_activities, (a) => a.lead_id);
      const newest = new Map(data.lead_scores.toSorted((a, b) => a.created_at.localeCompare(b.created_at)).map((s) => [s.lead_id, s.fit_score]));
      return [...new Set([...activities.keys(), ...newest.keys()])].map((lead_id) => {
        const own = activities.get(lead_id) ?? [];
        const { score, optedOut } = engagement(own, data.scoring_rules, now);
        const asked = own.filter((a) => a.type === "quote_requested").map((a) => a.occurred_at).sort();
        return { lead_id, fit: newest.get(lead_id) ?? null, engagement: score, opted_out: optedOut, first_quote_request: asked[0] ?? null };
      });
    },
    async list<T extends TableName>(table: T, query: Query<Tables[T]> = {}) {
      const tests = [
        ...entries(query.eq).map(([k, v]) => (r: Tables[T]) => r[k] === v),
        ...entries(query.in).map(([k, v]) => (r: Tables[T]) => (v as unknown[]).includes(r[k])),
        ...entries(query.gte).map(([k, v]) => (r: Tables[T]) => r[k] === v || compare(r[k], v, false) < 0),
        ...entries(query.lte).map(([k, v]) => (r: Tables[T]) => r[k] === v || compare(r[k], v, true) < 0),
      ];
      const rows = rowsOf(table).filter((r) => tests.every((t) => t(r)));
      if (query.order) {
        const { by, ascending = true } = query.order;
        rows.sort((a, b) => compare(a[by], b[by], ascending));
      }
      return structuredClone(rows.slice(0, query.limit));
    },
    async get(table, id) {
      return structuredClone(find(table, id) ?? null);
    },
    async insert<T extends TableName>(table: T, rows: Partial<Tables[T]>[]) {
      const created = rows.map((row) => complete(table, {
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
        ...DEFAULTS[table](),
        ...row,
        business_id: business.id,
      } as unknown as Tables[T]));
      rowsOf(table).push(...structuredClone(created));
      return created;
    },
    async update(table, id, patch) {
      const row = find(table, id);
      if (!row) throw new Error(`Could not update ${table}: not found`);
      complete(table, Object.assign(row, structuredClone(patch)));
      return structuredClone(row);
    },
    async claim(table, id, expected, patch) {
      const row = find(table, id);
      if (!row || entries(expected).some(([k, v]) => row[k] !== v)) return null;
      complete(table, Object.assign(row, structuredClone(patch)));
      return structuredClone(row);
    },
    async remove(table, id) {
      const i = rowsOf(table).findIndex((r) => r.id === id);
      if (i < 0) return;
      rowsOf(table).splice(i, 1);
      const { key, gone = [], emptied = [] } = ON_REMOVE[table] ?? { key: "" };
      const pointing = (t: TableName) => (rowsOf(t) as unknown as Record<string, unknown>[]).filter((r) => r[key] === id);
      for (const t of gone) for (const row of pointing(t)) await this.remove(t, row.id as string);
      for (const t of emptied) for (const row of pointing(t)) row[key] = null;
    },
  };
}

const entries = <O extends object>(o: O | undefined) => Object.entries(o ?? {}) as [keyof O & keyof never, O[keyof O]][];

/** Empty values always sort last, as they do in the Supabase provider. */
function compare(a: unknown, b: unknown, ascending: boolean) {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return (a < b ? -1 : 1) * (ascending ? 1 : -1);
}
