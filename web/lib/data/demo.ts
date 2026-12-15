import { engagement } from "@/lib/scoring";
import { phoneKey } from "@/lib/phone";
import { DAY_MS, indiaDay } from "@/lib/time";
import { generateDemoData, IMPOSTER } from "./generator";
import type { BusinessStore, Db, Query } from "./provider";
import { planProducts, productList } from "./products";
import { INSERT_ORDER, type Business, type ProductRow, type ChatMessage, type Conversation, type DemoData, type TableName, type Tables } from "./types";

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
    last_contacted_at: null, converted_at: null, is_demo: false, referred_by: null, marketing_ok: false,
  }),
  chat_imports: () => ({ chats: 1, messages: 0, date_from: null, date_to: null, errors: [] }),
  conversations: () => ({ channel: "whatsapp", first_at: null, last_at: null, last_in_at: null, unread_since: null, read_until: null }),
  messages: () => ({ import_id: null, sender_label: "", original: null, kind: "text", time_known: true }),
  extractions: () => ({ message_id: null, status: "proposed", recorded: false, decided_at: null }),
  products: () => ({ unit: "", options: {}, active: true, position: 0 }),
  quotes: () => ({ status: "draft", discount: 0, advance_pct: 50, needed_by: null, notes: "", created_from_extraction: null, payment_link_id: null, payment_link_url: null, sent_at: null, viewed_at: null, decided_at: null }),
  quote_items: () => ({ product_id: null, position: 0 }),
  orders: () => ({ quote_id: null, status: "confirmed", paid: 0, due_on: null, delivered_on: null, updated_at: new Date().toISOString() }),
  actions: () => ({ quote_id: null, order_id: null, expected_inr: null, probability: null, prob_low: null, prob_high: null, evidence: { note: "", at: null, href: "" }, status: "open", snoozed_until: null, done_at: null }),
  push_subscriptions: () => ({ last_sent_on: null }),
  review_requests: () => ({ asked_at: new Date().toISOString(), said_done_at: null }),
  referral_codes: () => ({}),
  occasions: () => ({ lead_id: null, recurring: false, source: "owner", created_from_extraction: null }),
  order_events: () => ({ amount: null, note: "", external_id: null, at: new Date().toISOString() }),
  business_facts: () => ({ source: "owner", evidence_message_id: null, status: "active", updated_at: new Date().toISOString() }),
  open_question_log: () => ({ answered_fact_id: null }),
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

/** Fixed ids, so links to a product survive a restart of the demo. */
const productId = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;

export function createDemoStore(now = new Date()): Store {
  const id = "00000000-0000-4000-8000-000000000001";
  const products: ProductRow[] = IMPOSTER.products.map((p, n) => ({ id: productId(n), business_id: id, created_at: now.toISOString(), name: p.name, unit: p.unit, unit_price: p.price, options: {}, active: true, position: n }));
  const data = generateDemoData({ businessId: id, now, products: productList(products) });
  data.products = products;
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
    find: async () => ({ ...structuredClone(store.business), products: productList(store.data.products) }),
    async save(input) {
      const { products, ...rest } = structuredClone(input);
      Object.assign(store.business, rest);
      const plan = planProducts(store.data.products, products);
      const db = demoDb(store);
      for (const { id, patch } of plan.update) await db.update("products", id, patch);
      await db.insert("products", plan.insert);
      return { ...structuredClone(store.business), products: productList(store.data.products) };
    },
    async remove() {
      throw new Error("The demo business cannot be deleted. Restart the app to reset it.");
    },
    db: () => demoDb(store),
  };
}

/** What the database does to rows that point at a removed one, see the foreign keys in supabase/schemas/01_tables.sql. */
const ON_REMOVE: { [T in TableName]?: { gone?: TableName[]; emptied?: TableName[]; key: string } } = {
  leads: { key: "lead_id", gone: ["lead_scores", "lead_activities", "sequences", "followup_messages", "conversations", "extractions", "open_question_log", "quotes", "orders", "actions", "review_requests", "referral_codes", "occasions"] },
  quotes: { key: "quote_id", gone: ["quote_items", "actions"], emptied: ["orders"] },
  orders: { key: "order_id", gone: ["order_events", "actions", "review_requests"] },
  conversations: { key: "conversation_id", gone: ["messages", "extractions"] },
  sequences: { key: "sequence_id", gone: ["followup_messages"] },
  message_tests: { key: "test_id", emptied: ["followup_messages"] },
  campaigns: { key: "campaign_id", gone: ["campaign_metrics"], emptied: ["campaign_runs", "leads", "sequences", "content_items", "social_posts"] },
  content_items: { key: "content_item_id", emptied: ["social_posts"] },
  segments: { key: "segment_id", emptied: ["campaigns", "campaign_runs"] },
  campaign_runs: { key: "run_id", emptied: ["ai_generations"] },
  business_facts: { key: "answered_fact_id", emptied: ["open_question_log"] },
};

function demoDb({ business, data }: Store): Db {
  const rowsOf = <T extends TableName>(table: T) => data[table] as Tables[T][];
  const find = <T extends TableName>(table: T, id: string) => rowsOf(table).find((r) => r.id === id);
  const drop = (gone: (m: ChatMessage) => boolean) => {
    const ids = new Set(data.messages.filter(gone).map((m) => m.id));
    data.messages = data.messages.filter((m) => !ids.has(m.id));
    for (const e of data.extractions) if (e.message_id && ids.has(e.message_id)) e.message_id = null;
    for (const f of data.business_facts) if (f.evidence_message_id && ids.has(f.evidence_message_id)) f.evidence_message_id = null;
  };
  /** When a chat began, ended, and when the customer last wrote. */
  const measure = (talk: Conversation) => {
    const own = data.messages.filter((m) => m.conversation_id === talk.id);
    const times = own.map((m) => m.sent_at).sort();
    talk.first_at = times[0] ?? null;
    talk.last_at = times.at(-1) ?? null;
    talk.last_in_at = own.filter((m) => m.direction === "in" && m.kind !== "system" && m.time_known).map((m) => m.sent_at).sort().at(-1) ?? null;
  };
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
      // A removed customer no longer credits the leads they referred.
      if (table === "leads") for (const lead of data.leads) if (lead.referred_by === id) lead.referred_by = null;
    },
    // These two do the same as import_chat and remove_chat_import in supabase/schemas/02_functions.sql.
    // Nothing here can fail halfway, so it needs no transaction.
    async importChat(plan) {
      const file = plan.import?.id ?? null;
      const known = data.conversations.filter((c) => c.channel === plan.channel && c.title === plan.title).sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
      let person = plan.lead_id ?? known?.lead_id ?? null;
      const is_new = person === null;
      if (person === null) {
        const [lead] = await this.insert("leads", [{
          ...plan.lead, source: "whatsapp", origin: plan.origin ?? "import", status: plan.last_out_at ? "contacted" : "new",
          chat_import_id: file, last_contacted_at: plan.last_out_at, created_at: plan.first_at,
        }]);
        person = lead.id;
        await this.insert("lead_activities", [{ lead_id: person, type: "created", channel: plan.channel, body: plan.origin === "whatsapp" ? "Wrote to your WhatsApp number" : "Added from a WhatsApp chat", detail: { import_id: file }, occurred_at: plan.first_at }]);
      }
      let talk = data.conversations.find((c) => c.lead_id === person && c.channel === plan.channel);
      if (talk) talk.title = plan.title;
      else {
        const [made] = await this.insert("conversations", [{ lead_id: person, channel: plan.channel, title: plan.title }]);
        talk = find("conversations", made.id)!;
      }
      const same = (m: { direction: string; body: string }) => `${m.direction}\n${m.body}`;
      const timed = new Set(plan.messages.filter((m) => m.time_known).map(same));
      drop((m) => m.conversation_id === talk.id && !m.time_known && timed.has(same(m)));
      const there = data.messages.filter((m) => m.conversation_id === talk.id);
      const keys = new Set(there.map((m) => m.dedupe_key));
      const said = new Set(there.filter((m) => m.time_known).map(same));
      const fresh = plan.messages.filter((m) => !keys.has(m.dedupe_key) && Boolean(keys.add(m.dedupe_key)) && (m.time_known || !said.has(same(m))));
      if (fresh.length > 0) {
        if (plan.import) await this.insert("chat_imports", [{ ...plan.import, messages: fresh.length, date_from: plan.first_at, date_to: plan.last_at }]);
        await this.insert("messages", fresh.map((m) => ({ ...m, conversation_id: talk.id, import_id: file })));
        measure(talk);
        if (Date.parse(plan.last_at) > Date.now() - 60 * DAY_MS) talk.unread_since = new Date().toISOString();
        const replied = new Set(data.lead_activities.filter((a) => a.lead_id === person && a.type === "reply_received").map((a) => indiaDay(new Date(a.occurred_at))));
        await this.insert("lead_activities", plan.replies.filter((at) => !replied.has(indiaDay(new Date(at)))).map((at) => ({
          lead_id: person, type: "reply_received" as const, channel: plan.channel, body: "Replied in the chat", detail: { import_id: file }, occurred_at: at,
        })));
        const lead = find("leads", person)!;
        if (plan.last_out_at && !is_new) {
          if (lead.status === "new") {
            lead.status = "contacted";
            await this.insert("lead_activities", [{ lead_id: person, type: "status_changed", body: "Moved from new to contacted", detail: { from: "new", to: "contacted" }, occurred_at: plan.last_out_at }]);
          }
          if (!lead.last_contacted_at || lead.last_contacted_at < plan.last_out_at) lead.last_contacted_at = plan.last_out_at;
        }
      }
      return { lead_id: person, conversation_id: talk.id, import_id: fresh.length > 0 ? file : null, added: fresh.length, new_lead: is_new };
    },
    async removeChatImport(id) {
      if (!find("chat_imports", id)) return null;
      const gone = data.messages.filter((m) => m.import_id === id);
      const talks = data.conversations.filter((c) => gone.some((m) => m.conversation_id === c.id));
      data.extractions = data.extractions.filter((e) => !gone.some((m) => m.id === e.message_id));
      drop((m) => m.import_id === id);
      data.lead_activities = data.lead_activities.filter((a) => (a.detail as { import_id?: string }).import_id !== id || !talks.some((c) => c.lead_id === a.lead_id));
      for (const talk of talks) {
        if (data.messages.some((m) => m.conversation_id === talk.id)) measure(talk);
        else await this.remove("conversations", talk.id);
      }
      const unused = data.leads.filter((l) => l.chat_import_id === id && !l.email && !l.instagram && !l.campaign_id && !l.interest && !l.est_value
        && !data.conversations.some((c) => c.lead_id === l.id) && !data.lead_activities.some((a) => a.lead_id === l.id) && !data.sequences.some((s) => s.lead_id === l.id));
      for (const lead of unused) await this.remove("leads", lead.id);
      for (const lead of data.leads) if (lead.chat_import_id === id) lead.chat_import_id = null;
      await this.remove("chat_imports", id);
      return { messages: gone.length, leads: unused.length };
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
