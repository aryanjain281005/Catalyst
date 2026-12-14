import type { SupabaseClient } from "@supabase/supabase-js";
import { newSlug } from "@/lib/slug";
import type { BusinessStore, Db, LeadStats, NewRow, Query } from "./provider";
import type { Business, ChatSaved, TableName, Tables } from "./types";

const PAGE = 1000; // Supabase returns at most this many rows per request.
type Listed<S> = S extends `${infer First}, ${infer Rest}` ? First | Listed<Rest> : S;
/** A column of Business that is missing from the list doesn't compile. */
const every = <S extends string>(columns: S & ([Exclude<keyof Business, Listed<S>>] extends [never] ? S : never)): S => columns;
const BUSINESS_COLUMNS = every("id, name, website, city, products, audience, tone, voice_examples, language, brand_colours, keep_chat_text, is_demo, public_slug, created_at");

function check<T>({ data, error }: { data: T; error: { message: string } | null }, action: string): NonNullable<T> {
  if (error) throw new Error(`Could not ${action}: ${error.message}`);
  return data as NonNullable<T>;
}

export function supabaseBusinessStore(client: SupabaseClient): BusinessStore {
  const find = async () => {
    const { data, error } = await client.from("businesses").select(BUSINESS_COLUMNS).maybeSingle();
    if (error) throw new Error(`Could not load the business profile: ${error.message}`);
    return data as Business | null;
  };
  return {
    find,
    async save(input) {
      const current = await find();
      const query = current
        ? client.from("businesses").update(input).eq("id", current.id)
        : client.from("businesses").insert({ ...input, public_slug: newSlug(input.name) });
      return check(await query.select(BUSINESS_COLUMNS).single(), "save the business profile") as Business;
    },
    async remove() {
      const current = await find();
      if (current) check(await client.from("businesses").delete().eq("id", current.id).select("id"), "delete the business");
    },
    db: (businessId) => supabaseDb(client, businessId),
  };
}

/** The business behind a public form address. Needs the service client, because the visitor has no account. */
export async function businessBySlug(client: SupabaseClient, slug: string) {
  const { data, error } = await client.from("businesses").select(BUSINESS_COLUMNS).eq("public_slug", slug).maybeSingle();
  if (error) throw new Error(`Could not load the form: ${error.message}`);
  return data && { business: data as Business, db: supabaseDb(client, data.id) };
}

/** Every business with a message or post to handle now. Needs the service client, because it looks across accounts. */
export async function dueBusinesses(client: SupabaseClient, now: Date) {
  const at = now.toISOString();
  const rows = await Promise.all([
    client.from("followup_messages").select("business_id").eq("status", "scheduled").lte("scheduled_at", at).order("scheduled_at").limit(PAGE),
    client.from("followup_messages").select("business_id").eq("status", "sending").limit(PAGE),
    client.from("social_posts").select("business_id").eq("status", "scheduled").lte("scheduled_at", at).order("scheduled_at").limit(PAGE),
    client.from("conversations").select("business_id").lte("unread_since", new Date(now.getTime() - 60_000).toISOString()).order("unread_since").limit(PAGE),
  ]);
  const ids = [...new Set(rows.flatMap((r) => check(r, "find due work").map((x) => x.business_id as string)))];
  if (ids.length === 0) return [];
  const businesses = check(await client.from("businesses").select(BUSINESS_COLUMNS).in("id", ids.slice(0, 100)), "load businesses") as Business[];
  return businesses.map((business) => ({ business, db: supabaseDb(client, business.id) }));
}

function supabaseDb(client: SupabaseClient, businessId: string): Db {
  // Row level security already limits access. The explicit business_id filter
  // keeps queries on the index and makes the scope obvious.
  const every = async <R>(view: string, columns: string) => {
    const rows: R[] = [];
    for (;;) {
      const page = check(await client.from(view).select(columns).eq("business_id", businessId).order("lead_id").range(rows.length, rows.length + PAGE - 1), `load ${view}`) as R[];
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  };
  return {
    // The database uses its own clock for this.
    async leadStats() {
      const [scores, active] = await Promise.all([
        every<{ lead_id: string; fit_score: number }>("latest_lead_scores", "lead_id, fit_score"),
        every<Omit<LeadStats, "fit">>("lead_engagement", "lead_id, engagement, opted_out, first_quote_request"),
      ]);
      const fit = new Map(scores.map((s) => [s.lead_id, s.fit_score]));
      const known = new Set(active.map((a) => a.lead_id));
      return [
        ...active.map((a) => ({ ...a, fit: fit.get(a.lead_id) ?? null })),
        ...scores.filter((s) => !known.has(s.lead_id)).map((s) => ({ lead_id: s.lead_id, fit: s.fit_score, engagement: 0, opted_out: false, first_quote_request: null })),
      ];
    },
    async list<T extends TableName>(table: T, query: Query<Tables[T]> = {}) {
      const rows: Tables[T][] = [];
      const limit = query.limit ?? Infinity;
      while (rows.length < limit) {
        let q = client.from(table).select("*").eq("business_id", businessId);
        for (const [k, v] of Object.entries(query.eq ?? {})) q = v === null ? q.is(k, null) : q.eq(k, v);
        for (const [k, v] of Object.entries(query.in ?? {})) q = q.in(k, v as unknown[]);
        for (const [k, v] of Object.entries(query.gte ?? {})) q = q.gte(k, v);
        for (const [k, v] of Object.entries(query.lte ?? {})) q = q.lte(k, v);
        if (query.order) q = q.order(query.order.by, { ascending: query.order.ascending ?? true, nullsFirst: false });
        const want = Math.min(PAGE, limit - rows.length);
        const page = check(
          await q.order("id").range(rows.length, rows.length + want - 1),
          `load ${table}`,
        ) as Tables[T][];
        rows.push(...page);
        if (page.length < want) break;
      }
      return rows;
    },
    async get<T extends TableName>(table: T, id: string) {
      const { data, error } = await client
        .from(table).select("*").eq("business_id", businessId).eq("id", id).maybeSingle();
      if (error) throw new Error(`Could not load ${table}: ${error.message}`);
      return data as Tables[T] | null;
    },
    async insert(table, rows) {
      const saved = [];
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500).map((r) => ({ ...r, business_id: businessId }));
        saved.push(...check(await client.from(table).insert(chunk).select(), `save ${table}`));
      }
      return saved;
    },
    async update(table, id, patch) {
      return check(
        await client.from(table).update(patch as never).eq("business_id", businessId).eq("id", id).select().single(),
        `update ${table}`,
      );
    },
    async claim<T extends TableName>(table: T, id: string, expected: Partial<Tables[T]>, patch: NewRow<T>) {
      let q = client.from(table).update(patch as never).eq("business_id", businessId).eq("id", id);
      for (const [k, v] of Object.entries(expected)) q = v === null ? q.is(k, null) : q.eq(k, v as never);
      const { data, error } = await q.select().maybeSingle();
      if (error) throw new Error(`Could not update ${table}: ${error.message}`);
      return data as Tables[T] | null;
    },
    async remove(table, id) {
      check(await client.from(table).delete().eq("business_id", businessId).eq("id", id).select("id"), `delete from ${table}`);
    },
    async importChat(plan) {
      return check(await client.rpc("import_chat", { plan: { ...plan, business_id: businessId } }), "save the chat") as ChatSaved;
    },
    async removeChatImport(id) {
      const { data, error } = await client.rpc("remove_chat_import", { file: id });
      if (error) throw new Error(`Could not remove the import: ${error.message}`);
      return data as { messages: number; leads: number } | null;
    },
  };
}
