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

describe("after the sale", () => {
  let orderA: string;
  beforeAll(async () => {
    // A repeat order: no quote.
    [{ id: orderA }] = await as<{ id: string }>("authenticated", A, `insert into orders (business_id, lead_id, total) values ('${shopA}', '${leadA}', 1000) returning id`);
  });

  it("ask for a review once per order, and stay private", async () => {
    const ask = `insert into review_requests (business_id, lead_id, order_id) values ('${shopA}', '${leadA}', '${orderA}')`;
    await as("authenticated", A, ask);
    await expect(as("authenticated", A, ask)).rejects.toThrow(/duplicate key/);
    await expect(as("authenticated", B, `insert into review_requests (business_id, lead_id, order_id) select id, '${leadA}', '${orderA}' from businesses`)).rejects.toThrow(/foreign key/);
    for (const table of ["review_requests", "referral_codes", "occasions"]) {
      expect(await as("authenticated", B, `select * from ${table} where business_id = '${shopA}'`)).toEqual([]);
      await expect(as("anon", null, `select * from ${table}`)).rejects.toThrow(/permission denied/);
    }
  });

  it("give referral codes of six clear letters, unique across every shop", async () => {
    const code = (business: string, lead: string, c: string) => `insert into referral_codes (business_id, lead_id, code) values ('${business}', '${lead}', '${c}')`;
    await as("authenticated", A, code(shopA, leadA, "ABC234"));
    await expect(as("authenticated", A, code(shopA, leadA, "XYZ234"))).rejects.toThrow(/duplicate key/);
    const [{ id: shopB }] = await as<{ id: string }>("authenticated", B, "select id from businesses");
    const [{ id: leadB }] = await as<{ id: string }>("authenticated", B, "select id from leads");
    await expect(as("authenticated", B, code(shopB, leadB, "ABC234"))).rejects.toThrow(/duplicate key/);
    for (const bad of ["abc234", "ABC10O", "ABCD"]) await expect(as("authenticated", B, code(shopB, leadB, bad))).rejects.toThrow(/check constraint/);
  });

  it("credit a referrer of the same shop only, never the lead itself, and forget it when the referrer goes", async () => {
    const [{ id: friend }] = await as<{ id: string }>("authenticated", A, `insert into leads (business_id, name) values ('${shopA}', 'Friend') returning id`);
    await as("authenticated", A, `update leads set referred_by = '${friend}', marketing_ok = true where id = '${leadA}'`);
    await expect(as("authenticated", A, `update leads set referred_by = id where id = '${leadA}'`)).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", B, `update leads set referred_by = '${leadA}'`)).rejects.toThrow(/foreign key/);
    await as("authenticated", A, `delete from leads where id = '${friend}'`);
    expect(await as("authenticated", A, `select referred_by, marketing_ok from leads where id = '${leadA}'`)).toEqual([{ referred_by: null, marketing_ok: true }]);
  });

  it("let every owner read the shared calendar but change only their own dates", async () => {
    await db.exec(`insert into occasions (business_id, name, date, source) values (null, 'Diwali', '2027-10-29', 'calendar')`);
    expect(await as("authenticated", B, "select name from occasions where business_id is null")).toEqual([{ name: "Diwali" }]);
    expect(await as("authenticated", B, "update occasions set name = 'x' where business_id is null returning id")).toEqual([]);
    expect(await as("authenticated", B, "delete from occasions where business_id is null returning id")).toEqual([]);
    await expect(as("authenticated", B, `insert into occasions (business_id, name, date) values (null, 'Mine', '2027-01-01')`)).rejects.toThrow(/row-level security/);
    await as("authenticated", A, `insert into occasions (business_id, lead_id, name, date, recurring) values ('${shopA}', '${leadA}', 'Birthday', '2001-03-04', true)`);
    await expect(as("authenticated", A, `insert into occasions (business_id, name, date) values ('${shopA}', '', '2027-01-01')`)).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", A, `insert into occasions (business_id, name, date, source) values ('${shopA}', 'x', '2027-01-01', 'guess')`)).rejects.toThrow(/check constraint/);
  });

  it("take a review link only when it is https", async () => {
    await as("authenticated", A, `update businesses set review_url = 'https://g.page/r/abc/review'`);
    await expect(as("authenticated", A, `update businesses set review_url = 'javascript:alert(1)'`)).rejects.toThrow(/check constraint/);
  });

  it("accept every after-sale row the demo makes", async () => {
    const store = demoBusinessStore(createDemoStore(new Date()));
    const demo = store.db((await store.find())!.id);
    const occasions = await demo.list("occasions");
    expect(occasions.length).toBeGreaterThan(0);
    await as("authenticated", A, `insert into occasions (business_id, lead_id, name, date, recurring, source) values ${occasions.map((o) => `('${shopA}', '${leadA}', '${o.name.replaceAll("'", "''")}', '${o.date}', ${o.recurring}, '${o.source}')`).join(", ")}`);
    for (const r of await demo.list("referral_codes")) expect(r.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
});
