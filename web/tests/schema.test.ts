import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { generateDemoData } from "@/lib/data/generator";
import { INSERT_ORDER, type LeadActivity, type ScoringRule } from "@/lib/data/types";
import { parseExport } from "@/lib/chat-import/parse";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { ChatPlan, ChatSaved } from "@/lib/data/types";
import { phoneKey } from "@/lib/phone";
import { planChat } from "@/lib/services/conversations";
import { engagement } from "@/lib/scoring";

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
    `select viewname, definition from pg_views where schemaname = 'public' order by 1`,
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

  it("finds a person by phone the same way the app does, without reading every lead", async () => {
    const typed = ["+91 98765 43210", "098765-43210", "(98765) 43210", "00000 12345", "12", "---", ""];
    for (const phone of typed) {
      const [row] = await as<{ phone_key: string | null }>("authenticated", A, `insert into leads (business_id, name, phone) select id, 'Key', '${phone}' from businesses returning phone_key`);
      expect(row.phone_key).toBe(phoneKey(phone));
    }
    await db.exec("set enable_seqscan = off");
    const plan = JSON.stringify((await db.query(`explain select * from leads where business_id = '${A}' and phone_key in ('9876543210')`)).rows);
    await db.exec("reset enable_seqscan; delete from leads where name = 'Key'");
    expect(plan).toContain("phone_key");
    expect(plan).toContain("Index");
  });

  // Every guest gets their own copy, so a second one must fit beside the first: nothing in it may clash
  // with a column that is unique across all businesses, such as quote tokens or referral codes.
  it("accepts the whole demo data set, inserted as the owner, and a second copy for another owner", async () => {
    for (const [owner, other] of [[A, B], [B, A]]) {
      const [{ id }] = await as<{ id: string }>("authenticated", owner, "select id from businesses");
      const data = generateDemoData({ businessId: id, now: new Date(), uniqueIds: true });
      for (const table of INSERT_ORDER) {
        if (data[table].length === 0) continue;
        const columns = Object.keys(data[table][0]).join(", ");
        const rows = JSON.stringify(data[table]).replaceAll("'", "''");
        await as("authenticated", owner, `insert into ${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::${table}, '${rows}')`);
        const [{ n }] = await as<{ n: number }>("authenticated", owner, `select count(*)::int as n from ${table}`);
        expect(n).toBeGreaterThanOrEqual(data[table].length);
        expect(await as("authenticated", other, `select 1 from ${table} where business_id = '${id}'`)).toEqual([]);
      }
    }
    // Later tests expect B to own nothing yet.
    for (const table of [...INSERT_ORDER].reverse()) await as("authenticated", B, `delete from ${table}`);
  });

  it("adds up engagement exactly like the app does, and shows each owner only their own", async () => {
    const [{ id }] = await as<{ id: string }>("authenticated", A, "select id from businesses");
    await as("authenticated", A, `insert into lead_activities (business_id, lead_id, type, occurred_at) select business_id, id, t, now() - make_interval(hours => h)
      from (select business_id, id from leads where business_id = '${id}' order by id limit 5) l, (values ('site_visit', 1), ('site_visit', 1), ('site_visit', 2), ('site_visit', 3), ('link_clicked', 30), ('reply_received', -5)) v(t, h)`);
    const rows = await db.transaction(async (tx) => {
      const all = async <T>(sql: string) => (await tx.query<T>(sql)).rows;
      const [{ at }] = await all<{ at: Date }>("select now() as at");
      const activities = await all<{ lead_id: string; type: LeadActivity["type"]; occurred_at: Date }>(`select lead_id, type, occurred_at from lead_activities where business_id = '${id}'`);
      const rules = await all<ScoringRule>(`select * from scoring_rules where business_id = '${id}'`);
      const view = await all<{ lead_id: string; engagement: number; opted_out: boolean }>(`select * from lead_engagement where business_id = '${id}'`);
      return view.map((v) => {
        const own = activities.filter((a) => a.lead_id === v.lead_id).map((a) => ({ type: a.type, occurred_at: a.occurred_at.toISOString() }));
        return { view: [v.engagement, v.opted_out], app: (({ score, optedOut }) => [score, optedOut])(engagement(own, rules, at)) };
      });
    });
    expect(rows.length).toBeGreaterThan(100);
    expect(new Set(rows.map((r) => r.view[0])).size).toBeGreaterThan(20);
    for (const r of rows) expect(r.view).toEqual(r.app);
    expect(await as("authenticated", B, `select 1 from lead_engagement where business_id = '${id}'`)).toEqual([]);
    await expect(as("anon", null, "select * from lead_engagement")).rejects.toThrow(/permission denied/);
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
    await fresh.exec(`insert into leads (business_id, name) select id, 'Asha' from businesses;
      insert into conversations (business_id, lead_id, channel, title, unread_since) select business_id, id, 'whatsapp', 'Asha', now() from leads`);
    expect(await call()).toBe(false); // The chat may still be growing.
    await fresh.exec("update conversations set unread_since = now() - interval '2 minutes'");
    expect(await call()).toBe(true);
    for (const role of ["anon", "authenticated"]) {
      await expect(fresh.transaction(async (tx) => { await tx.exec(`set local role ${role}`); await tx.query("select private.call_app_when_due()"); })).rejects.toThrow(/permission denied/);
    }
  }, 30_000);
});

describe("saving a chat", () => {
  const now = new Date("2026-12-14T06:30:00Z");
  const first = "20/11/26, 9:41 pm - Asha: Hi\n20/11/26, 9:42 pm - Me: Hello\n21/11/26, 10:00 am - Asha: ok\n21/11/26, 10:00 am - Asha: ok";
  const plan = (text: string, n: number, more: Partial<ChatPlan> = {}): ChatPlan => {
    const chat = parseExport(text, { now });
    if (!chat.ok) throw new Error(chat.message);
    const file = { id: `00000000-0000-4000-9000-00000000000${n}`, file_name: `${n}.txt`, errors: [] };
    return { ...planChat({ keep_chat_text: false }, { channel: "whatsapp", title: "Asha", lead_id: null, lead: { name: "Asha", phone: "+91 90000 11111" }, file, lines: chat.lines, isOwner: (s) => s === "Me" }, now), ...more };
  };
  const shop = async (uid: string) => (await as<{ id: string }>("authenticated", uid, "select id from businesses"))[0].id;
  const save = async (uid: string, p: ChatPlan, business?: string) =>
    (await as<{ r: ChatSaved }>("authenticated", uid, `select import_chat('${JSON.stringify({ ...p, business_id: business ?? await shop(uid) }).replaceAll("'", "''")}'::jsonb) as r`))[0].r;
  const take = async (uid: string, id: string) => (await as<{ r: unknown }>("authenticated", uid, `select remove_chat_import('${id}') as r`))[0].r;
  const tables = ["chat_imports", "conversations", "messages"] as const;
  const IDS = /[0-9a-f]{8}-[0-9a-f-]{27}/g;
  /** Everything about Asha, without ids and the time it was saved. */
  const look = async (read: (sql: string) => Promise<Record<string, unknown>[]>) => {
    const iso = (c: string) => `to_char(${c} at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS.MS') as ${c}`;
    return {
      leads: await read(`select name, phone, phone_key, source, origin, status, chat_import_id is not null as imported, ${iso("last_contacted_at")}, ${iso("created_at")} from leads where name = 'Asha'`),
      log: await read(`select type, channel, body, ${iso("occurred_at")} from lead_activities where lead_id in (select id from leads where name = 'Asha') order by occurred_at, type`),
      chats: await read(`select title, channel, unread_since is not null as unread, ${iso("first_at")}, ${iso("last_at")}, ${iso("last_in_at")} from conversations where title = 'Asha'`),
      files: await read(`select file_name, chats, messages, ${iso("date_from")}, ${iso("date_to")} from chat_imports order by file_name`),
      messages: await read(`select direction, sender_label, body, kind, time_known, import_id is not null as imported, ${iso("sent_at")} from messages where conversation_id in (select id from conversations where title = 'Asha') order by sent_at, body`),
    };
  };

  it("does the same in the demo and in the database, import after import", async () => {
    const store = createDemoStore(now);
    const demo = demoBusinessStore(store).db(store.business.id);
    const at = (v: string | null) => (v ? v.replace("T", " ").replace("Z", "") : null);
    const inDemo = async () => {
      const [lead] = await demo.list("leads", { eq: { name: "Asha" } });
      const talks = await demo.list("conversations", { eq: { title: "Asha" } });
      const by = (...keys: string[]) => (a: object, b: object) => { for (const k of keys) { const [x, y] = [String((a as never)[k]), String((b as never)[k])]; if (x !== y) return x < y ? -1 : 1; } return 0; };
      return {
        leads: lead ? [{ name: lead.name, phone: lead.phone, phone_key: lead.phone_key, source: lead.source, origin: lead.origin, status: lead.status, imported: Boolean(lead.chat_import_id), last_contacted_at: at(lead.last_contacted_at), created_at: at(lead.created_at) }] : [],
        log: (lead ? await demo.list("lead_activities", { eq: { lead_id: lead.id } }) : []).sort(by("occurred_at", "type")).map((a) => ({ type: a.type, channel: a.channel, body: a.body, occurred_at: at(a.occurred_at) })),
        chats: talks.map((c) => ({ title: c.title, channel: c.channel, unread: Boolean(c.unread_since), first_at: at(c.first_at), last_at: at(c.last_at), last_in_at: at(c.last_in_at) })),
        files: (await demo.list("chat_imports")).filter((f) => /^\d\.txt$/.test(f.file_name)).sort(by("file_name")).map((f) => ({ file_name: f.file_name, chats: f.chats, messages: f.messages, date_from: at(f.date_from), date_to: at(f.date_to) })),
        messages: (await demo.list("messages")).filter((m) => talks.some((t) => t.id === m.conversation_id)).sort(by("sent_at", "body")).map((m) => ({ direction: m.direction, sender_label: m.sender_label, body: m.body, kind: m.kind, time_known: m.time_known, imported: Boolean(m.import_id), sent_at: at(m.sent_at) })),
      };
    };
    const inDb = () => look((sql) => as("authenticated", A, sql));
    const pasted = plan(first, 0);
    const steps: ChatPlan[] = [
      plan(first, 1),
      plan(first, 2),
      { ...pasted, import: null, replies: [], last_out_at: null, messages: ["ok", "new words", "more"].map((body, i) => ({ ...pasted.messages[0], body, time_known: false, dedupe_key: `p${i}`, sent_at: `2026-12-01T00:00:00.00${i}Z` })) },
      plan(`${first}\n22/11/26, 9:00 am - Me: ready\n23/11/26, 9:00 am - Asha: new words`, 3),
    ];
    for (const step of steps) {
      const [a, b] = [await save(A, step), await demo.importChat(step)];
      expect({ ...a, lead_id: 0, conversation_id: 0 }).toEqual({ ...b, lead_id: 0, conversation_id: 0 });
      expect(await inDb()).toEqual(await inDemo());
    }
    const state = await inDb();
    expect(state.messages.map((m) => m.body)).toEqual(["Hi", "Hello", "ok", "ok", "ready", "new words", "more"]);
    expect(state.files.map((f) => f.messages)).toEqual([4, 2]);
    for (const n of [3, 1, 1]) {
      const id = plan(first, n).import!.id;
      expect(await take(A, id)).toEqual(await demo.removeChatImport(id));
      expect(await inDb()).toEqual(await inDemo());
    }
    await as("authenticated", A, "delete from leads where name = 'Asha'");
  });

  it("removes a suggestion with the words it quotes, and keeps it private", async () => {
    const { lead_id, conversation_id } = await save(A, plan(first, 1));
    await save(A, plan(`${first}\n22/11/26, 9:00 am - Asha: need 20 posters`, 2));
    const business = await shop(A);
    for (const body of ["Hi", "need 20 posters"]) {
      await as("authenticated", A, `insert into extractions (business_id, conversation_id, lead_id, message_id, type, quote, said_at)
        select business_id, conversation_id, '${lead_id}', id, 'requirement', body, sent_at from messages where conversation_id = '${conversation_id}' and body = '${body}'`);
    }
    const quotes = async (uid: string) => (await as<{ quote: string }>("authenticated", uid, "select quote from extractions order by quote")).map((r) => r.quote);
    expect(await quotes(A)).toEqual(["Hi", "need 20 posters"]);
    expect(await quotes(B)).toEqual([]);
    await expect(as("anon", null, "select * from extractions")).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", B, `insert into extractions (business_id, conversation_id, lead_id, type, quote, said_at) values ('${business}', '${conversation_id}', '${lead_id}', 'complaint', 'x', now())`)).rejects.toThrow(/row-level security/);
    await take(A, plan(first, 1).import!.id);
    expect(await quotes(A)).toEqual(["need 20 posters"]);
    // A message that is only replaced leaves the suggestion in place.
    await as("authenticated", A, "delete from messages where body = 'need 20 posters'");
    expect(await as("authenticated", A, "select message_id, business_id from extractions")).toEqual([{ message_id: null, business_id: business }]);
    await as("authenticated", A, "delete from leads where name = 'Asha'");
    expect(await quotes(A)).toEqual([]);
    await as("authenticated", A, "delete from chat_imports");
  });

  it("keeps saved answers and open questions private, and frees the question when its answer goes", async () => {
    const { lead_id } = await save(A, plan(first, 7));
    const business = await shop(A);
    const [{ id }] = await as<{ id: string }>("authenticated", A, `insert into business_facts (business_id, topic, question, answer, normalized) values ('${business}', 'other', 'Test?', 'Yes', 'test') returning id`);
    await as("authenticated", A, `insert into open_question_log (business_id, lead_id, question, normalized, answered_fact_id, asked_at) values ('${business}', '${lead_id}', 'Test?', 'test', '${id}', now())`);
    for (const table of ["business_facts", "open_question_log"]) {
      expect(JSON.stringify(await as("authenticated", B, `select * from ${table}`))).not.toContain(business);
      await expect(as("anon", null, `select * from ${table}`)).rejects.toThrow(/permission denied/);
    }
    await expect(as("authenticated", B, `insert into business_facts (business_id, topic, question, answer, normalized) values ('${business}', 'other', 'x', 'x', 'x')`)).rejects.toThrow(/row-level security/);
    await expect(as("authenticated", B, `insert into open_question_log (business_id, lead_id, question, normalized, asked_at) values ('${await shop(B)}', '${lead_id}', 'x', 'x', now())`)).rejects.toThrow(/foreign key/);
    await as("authenticated", A, `delete from business_facts where id = '${id}'`);
    expect(await as("authenticated", A, "select answered_fact_id from open_question_log where normalized = 'test'")).toEqual([{ answered_fact_id: null }]);
    await as("authenticated", A, "delete from leads where name = 'Asha'");
    expect(await as("authenticated", A, "select * from open_question_log where normalized = 'test'")).toEqual([]);
    await as("authenticated", A, "delete from chat_imports");
  });

  it("saves everything or nothing", async () => {
    const good = plan(first, 4);
    const broken = { ...good, messages: good.messages.map((m, i) => (i === 3 ? { ...m, direction: "sideways" as never } : m)) };
    await expect(save(A, broken)).rejects.toThrow(/messages_direction_check/);
    expect(await look((sql) => as("authenticated", A, sql))).toMatchObject({ leads: [], log: [], chats: [], files: [], messages: [] });
  });

  it("is private to each business", async () => {
    const { lead_id } = await save(A, plan(first, 5));
    for (const table of tables) {
      expect((await as("authenticated", A, `select * from ${table}`)).length, table).toBeGreaterThan(0);
      expect(await as("authenticated", B, `select * from ${table}`), table).toEqual([]);
      await expect(as("anon", null, `select * from ${table}`), table).rejects.toThrow(/permission denied/);
      await as("authenticated", B, `delete from ${table}`);
      expect((await as("authenticated", A, `select * from ${table}`)).length, table).toBeGreaterThan(0);
    }
    expect(await take(B, plan(first, 5).import!.id)).toBeNull();
    await expect(save(B, plan(first, 6), await shop(A))).rejects.toThrow(/row-level security/);
    await expect(save(B, plan(first, 6, { lead_id }))).rejects.toThrow(/foreign key/);
    await expect(as("anon", null, "select remove_chat_import(gen_random_uuid())")).rejects.toThrow(/permission denied/);
    expect(JSON.stringify(await as("authenticated", B, "select * from leads")).match(IDS) ?? []).not.toContain(lead_id);
    await as("authenticated", A, "delete from leads where name = 'Asha'; ");
  });
});
