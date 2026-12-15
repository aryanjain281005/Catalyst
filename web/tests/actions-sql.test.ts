import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import { refreshActions } from "@/lib/services/actions";
import { asRole, emptyDb, readSql } from "./sql";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
let db: PGlite;
let as: ReturnType<typeof asRole>;
let shopA: string;
let leadA: string;

const action = (key: string, extra = "") => `insert into actions (business_id, lead_id, kind, due_at, dedupe_key${extra ? `, ${extra.split("=")[0]}` : ""})
  values ('${shopA}', '${leadA}', 'gone_quiet', now(), '${key}'${extra ? `, ${extra.split("=").slice(1).join("=")}` : ""})`;

beforeAll(async () => {
  db = await emptyDb();
  as = asRole(db);
  await db.exec(`insert into auth.users values ('${A}', 'a@example.com', '{}'), ('${B}', 'b@example.com', '{}')`);
  for (const sql of readSql("migrations").map((m) => m.sql)) await db.exec(sql);
  for (const uid of [A, B]) {
    await as("authenticated", uid, `insert into businesses (name) values ('Shop ${uid.slice(-1)}')`);
    await as("authenticated", uid, `insert into leads (business_id, name) select id, 'Asha Verma' from businesses`);
  }
  [{ id: shopA }] = await as<{ id: string }>("authenticated", A, "select id from businesses");
  [{ id: leadA }] = await as<{ id: string }>("authenticated", A, "select id from leads");
}, 60_000);

describe("actions", () => {
  it("are made once per key, and refuse states that make no sense", async () => {
    await as("authenticated", A, action("gone_quiet:1"));
    await expect(as("authenticated", A, action("gone_quiet:1"))).rejects.toThrow(/duplicate key/);
    await expect(as("authenticated", A, action("x:2", "status='snoozed'"))).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", A, action("x:3", "status='done'"))).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", A, action("x:4", "prob_low, prob_high=0.6, 0.4"))).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", A, action("x:5", "expected_inr=-1"))).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", A, `insert into actions (business_id, lead_id, kind, due_at, dedupe_key) values ('${shopA}', '${leadA}', 'dance', now(), 'x:6')`)).rejects.toThrow(/check constraint/);
  });

  it("stay private to their business, and visitors can't reach them", async () => {
    for (const table of ["actions", "push_subscriptions"]) {
      expect(await as("authenticated", B, `select * from ${table} where business_id = '${shopA}'`)).toEqual([]);
      await expect(as("anon", null, `select * from ${table}`)).rejects.toThrow(/permission denied/);
    }
    // B can't hang an action on A's lead.
    await expect(as("authenticated", B, `insert into actions (business_id, lead_id, kind, due_at, dedupe_key) select id, '${leadA}', 'gone_quiet', now(), 'b:1' from businesses`)).rejects.toThrow(/foreign key/);
  });

  it("go when their lead goes", async () => {
    const [{ id }] = await as<{ id: string }>("authenticated", A, `insert into leads (business_id, name) values ('${shopA}', 'Gone') returning id`);
    await as("authenticated", A, `insert into actions (business_id, lead_id, kind, due_at, dedupe_key) values ('${shopA}', '${id}', 'new_enquiry', now(), 'new_enquiry:${id}')`);
    await as("authenticated", A, `delete from leads where id = '${id}'`);
    expect(await as("authenticated", A, `select 1 from actions where lead_id = '${id}'`)).toEqual([]);
  });

  it("accept every action the demo makes", async () => {
    const now = new Date();
    const store = demoBusinessStore(createDemoStore(now));
    const demo = store.db((await store.find())!.id);
    await refreshActions(demo, now);
    const rows = await demo.list("actions");
    expect(rows.length).toBeGreaterThan(10);
    // Only the columns, checked against the real constraints; the lead points at A's one lead.
    const values = rows.map((r) => `('${shopA}', '${leadA}', '${r.kind}', ${r.expected_inr ?? "null"}, ${r.probability ?? "null"}, ${r.prob_low ?? "null"}, ${r.prob_high ?? "null"}, '${JSON.stringify(r.evidence).replaceAll("'", "''")}', '${r.due_at}', 'demo:${r.dedupe_key}')`);
    await as("authenticated", A, `insert into actions (business_id, lead_id, kind, expected_inr, probability, prob_low, prob_high, evidence, due_at, dedupe_key) values ${values.join(", ")}`);
  });
});

describe("push subscriptions", () => {
  it("need an https endpoint, once each", async () => {
    const sub = (endpoint: string) => `insert into push_subscriptions (business_id, endpoint, p256dh, auth) values ('${shopA}', '${endpoint}', '${"k".repeat(40)}', '${"a".repeat(16)}')`;
    await as("authenticated", A, sub("https://push.example.test/1"));
    await expect(as("authenticated", A, sub("https://push.example.test/1"))).rejects.toThrow(/duplicate key/);
    await expect(as("authenticated", A, sub("http://push.example.test/2"))).rejects.toThrow(/check constraint/);
  });
});
