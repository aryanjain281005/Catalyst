import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { generateDemoData } from "@/lib/data/generator";
import { INSERT_ORDER } from "@/lib/data/types";

const supabase = join(__dirname, "../../supabase");
const read = (dir: string) =>
  readdirSync(join(supabase, dir))
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(supabase, dir, f), "utf8"));

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
let db: PGlite;

/** Runs a query the way the API would: as a role, with that user's id. */
async function as<T = Record<string, unknown>>(role: "anon" | "authenticated", uid: string | null, sql: string) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('app.uid', $1, true)", [uid ?? ""]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<T>(sql)).rows;
  });
}

/** An empty database with the small part of Supabase's auth schema that our SQL depends on. */
async function build(dir: "migrations" | "schemas", files = read(dir)) {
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
  for (const sql of files) await db.exec(sql);
  return db;
}

/** Everything a migration could forget: columns, rules, indexes, policies, functions, triggers and grants. */
async function shape(db: PGlite) {
  const queries = [
    `select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2`,
    `select conrelid::regclass::text, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2`,
    `select tablename, regexp_replace(indexdef, 'INDEX \\S+ ON', 'INDEX ON') as def from pg_indexes where schemaname = 'public' order by 1, 2`,
    `select tablename, policyname, cmd, roles::text, qual, with_check from pg_policies order by 1, 2`,
    `select proname, pg_get_functiondef(oid) from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) order by 1`,
    `select tgrelid::regclass::text, pg_get_triggerdef(oid) from pg_trigger where not tgisinternal order by 1, 2`,
    `select table_name, grantee, privilege_type from information_schema.table_privileges where table_schema = 'public' order by 1, 2, 3`,
  ];
  return Promise.all(queries.map(async (q) => (await db.query(q)).rows));
}

beforeAll(async () => {
  db = await build("migrations");
  await db.exec(`
    insert into auth.users values
      ('${A}', 'a@example.com', '{"full_name":"Owner A"}'),
      ('${B}', 'b@example.com', '{"full_name":"Owner B"}');
  `);
  for (const uid of [A, B]) {
    await as("authenticated", uid, `insert into businesses (name) values ('Shop')`);
    await as("authenticated", uid, `insert into leads (business_id, name) select id, 'Lead' from businesses`);
  }
});

describe("database schema", () => {
  it("ends up the same through the migrations as in the declarative schema files", async () => {
    expect(await shape(db)).toEqual(await shape(await build("schemas")));
  }, 30_000);

  it("stops treating unmeasured website numbers as zero", async () => {
    const [first, fix] = read("migrations");
    const fresh = await build("migrations", [first]);
    await fresh.exec(`
      insert into auth.users values ('${A}', 'a@example.com', '{}');
      insert into businesses (owner_id, name) values ('${A}', 'Shop');
      insert into leads (business_id, name) select id, 'By hand' from businesses;
      insert into leads (business_id, name, visits, time_on_site, pages_per_visit) select id, 'Tracked', 2, 90, 1.5 from businesses;
      insert into lead_scores (business_id, lead_id, fit_score, model_version) select business_id, id, 24, 'old' from leads;
    `);
    await fresh.exec(fix);
    expect((await fresh.query("select name, visits, (select count(*)::int from lead_scores s where s.lead_id = l.id) as scores from leads l order by name")).rows)
      .toEqual([{ name: "By hand", visits: null, scores: 0 }, { name: "Tracked", visits: 2, scores: 1 }]);
  }, 30_000);

  it("copies new and changed auth users into profiles", async () => {
    await db.exec(`update auth.users set email = 'new@example.com' where id = '${A}'`);
    expect(await as("authenticated", A, "select full_name, email from profiles")).toEqual([
      { full_name: "Owner A", email: "new@example.com" },
    ]);
  });

  it("shows each user only their own rows", async () => {
    for (const uid of [A, B]) {
      expect(await as("authenticated", uid, "select * from businesses")).toHaveLength(1);
      expect(await as("authenticated", uid, "select * from leads")).toHaveLength(1);
    }
  });

  it("blocks writing into another business", async () => {
    const [{ id }] = await as<{ id: string }>("authenticated", B, "select id from businesses");
    await expect(
      as("authenticated", A, `insert into leads (business_id, name) values ('${id}', 'Intruder')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("blocks linking a row to another business's lead", async () => {
    const [{ id }] = await as<{ id: string }>("authenticated", B, "select id from leads");
    await expect(
      as("authenticated", A, `insert into lead_activities (business_id, lead_id, type) select id, '${id}', 'note' from businesses`),
    ).rejects.toThrow(/foreign key/);
  });

  it("gives anonymous visitors nothing", async () => {
    await expect(as("anon", null, "select * from leads")).rejects.toThrow(/permission denied/);
  });

  it("accepts the whole demo data set, inserted as the owner", async () => {
    const [{ id }] = await as<{ id: string }>("authenticated", A, "select id from businesses");
    const data = generateDemoData({ businessId: id, now: new Date(), uniqueIds: true });
    for (const table of INSERT_ORDER) {
      if (data[table].length === 0) continue;
      const columns = Object.keys(data[table][0]).join(", ");
      const rows = JSON.stringify(data[table]).replaceAll("'", "''");
      await as("authenticated", A, `insert into ${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::${table}, '${rows}')`);
      const [{ n }] = await as<{ n: number }>("authenticated", A, `select count(*)::int as n from ${table}`);
      expect(n).toBeGreaterThanOrEqual(data[table].length);
      expect(await as("authenticated", B, `select 1 from ${table} where business_id = '${id}'`)).toEqual([]);
    }
  });

  it("deletes guests and everything they own after two days, and nobody else", async () => {
    const guest = (n: number) => `00000000-0000-4000-8000-0000000000${n}`;
    await db.exec(`
      insert into auth.users (id, is_anonymous, created_at) values ('${guest(11)}', true, now() - interval '49 hours'), ('${guest(12)}', true, now() - interval '47 hours');
      insert into auth.users (id, created_at) values ('${guest(13)}', now() - interval '90 days');
    `);
    for (const n of [11, 12, 13]) {
      await as("authenticated", guest(n), `insert into businesses (name) values ('Guest ${n}')`);
      await as("authenticated", guest(n), `insert into leads (business_id, name) select id, 'Lead' from businesses`);
    }
    expect((await db.query("select private.delete_old_guests() as n")).rows).toEqual([{ n: 1 }]);
    expect((await db.query("select b.name, count(l.id)::int as leads from businesses b join leads l on l.business_id = b.id where b.name like 'Guest%' group by 1 order by 1")).rows)
      .toEqual([{ name: "Guest 12", leads: 1 }, { name: "Guest 13", leads: 1 }]);
    await expect(as("authenticated", A, "select private.delete_old_guests()")).rejects.toThrow(/permission denied/);
  });

  it("turns on row level security for every table", async () => {
    const { rows } = await db.query(
      "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity",
    );
    expect(rows).toEqual([]);
  });

  it("wakes the app only when something is due, with the shared secret", async () => {
    const fresh = await build("migrations");
    // Small stand-ins for the parts of Supabase this needs.
    await fresh.exec(`
      create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
      create schema net; create table net.calls (url text, headers jsonb);
      create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
        returns bigint language sql as $$ insert into net.calls values (url, headers); select 1::bigint $$;
      insert into auth.users values ('${A}', 'a@example.com', '{}');
      insert into businesses (owner_id, name) values ('${A}', 'Shop');
      insert into social_posts (business_id, platform, caption, status, scheduled_at) select id, 'x', 'Hi', 'scheduled', now() + interval '1 hour' from businesses;
    `);
    const call = async () => (await fresh.query<{ called: boolean }>("select private.call_app_when_due() as called")).rows[0].called;
    expect(await call()).toBe(false);
    await fresh.exec("update social_posts set scheduled_at = now() - interval '1 minute'");
    expect(await call()).toBe(false); // No address or secret yet.
    await fresh.exec("insert into vault.decrypted_secrets values ('app_url', 'https://example.com/'), ('cron_secret', 's3')");
    expect(await call()).toBe(true);
    expect((await fresh.query("select url, headers->>'authorization' as auth from net.calls")).rows).toEqual([{ url: "https://example.com/api/cron/run-due", auth: "Bearer s3" }]);
    await fresh.exec("update social_posts set status = 'due'");
    expect(await call()).toBe(false);
    for (const role of ["anon", "authenticated"]) {
      await expect(fresh.transaction(async (tx) => { await tx.exec(`set local role ${role}`); await tx.query("select private.call_app_when_due()"); })).rejects.toThrow(/permission denied/);
    }
  }, 30_000);
});
