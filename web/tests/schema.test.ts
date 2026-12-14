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

beforeAll(async () => {
  db = new PGlite();
  // The small part of Supabase's auth schema that our SQL depends on.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
  `);
  for (const sql of read("migrations")) await db.exec(sql);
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
  it("has a first migration identical to the declarative schema files", () => {
    expect(read("migrations")[0]).toBe(read("schemas").join(""));
  });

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

  it("turns on row level security for every table", async () => {
    const { rows } = await db.query(
      "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity",
    );
    expect(rows).toEqual([]);
  });
});
