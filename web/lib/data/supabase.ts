import type { SupabaseClient } from "@supabase/supabase-js";
import { newSlug } from "@/lib/slug";
import type { BusinessStore, Db, NewRow, Query } from "./provider";
import type { Business, TableName, Tables } from "./types";

const PAGE = 1000; // Supabase returns at most this many rows per request.
const BUSINESS_COLUMNS =
  "id, name, website, city, products, audience, tone, voice_examples, is_demo, public_slug, created_at";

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
  ]);
  const ids = [...new Set(rows.flatMap((r) => check(r, "find due work").map((x) => x.business_id as string)))];
  if (ids.length === 0) return [];
  const businesses = check(await client.from("businesses").select(BUSINESS_COLUMNS).in("id", ids.slice(0, 100)), "load businesses") as Business[];
  return businesses.map((business) => ({ business, db: supabaseDb(client, business.id) }));
}

function supabaseDb(client: SupabaseClient, businessId: string): Db {
  // Row level security already limits access. The explicit business_id filter
  // keeps queries on the index and makes the scope obvious.
  return {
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
  };
}
