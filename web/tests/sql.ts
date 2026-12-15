import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const supabase = join(__dirname, "../../supabase");
export const readSql = (dir: string) =>
  readdirSync(join(supabase, dir)).filter((f) => f.endsWith(".sql")).sort().map((f) => ({ name: f, sql: readFileSync(join(supabase, dir, f), "utf8") }));

/** An empty database with the small part of Supabase's auth schema that our SQL depends on. */
export async function emptyDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', is_anonymous boolean not null default false, created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant usage on schema public to service_role;
  `);
  return db;
}

/** Runs a query the way the API would: as a role, with that user's id. */
export const asRole = (db: PGlite) => async <T = Record<string, unknown>>(role: "anon" | "authenticated", uid: string | null, sql: string, params: unknown[] = []) =>
  db.transaction(async (tx) => {
    await tx.query("select set_config('app.uid', $1, true)", [uid ?? ""]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<T>(sql, params)).rows;
  });
