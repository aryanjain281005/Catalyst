import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import type { Quote, QuoteItem } from "@/lib/data/types";
import { publicView } from "@/lib/quote-view";
import { asRole, emptyDb, readSql } from "./sql";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TOKEN = "AbCdEfGhIjKlMnOpQrStUv";
let db: PGlite;
let as: ReturnType<typeof asRole>;
let shopA: string;
let leadA: string;

/** A quote of two lines, sent, for the business of A. */
async function sentQuote(token: string, valid = "2999-01-01") {
  const [q] = await as<{ id: string }>("authenticated", A, `insert into quotes (business_id, lead_id, token, status, subtotal, discount, total, advance_pct, valid_until, sent_at)
    values ('${shopA}', '${leadA}', '${token}', 'sent', 1495, 95, 1400, 50, '${valid}', now()) returning id`);
  await as("authenticated", A, `insert into quote_items (business_id, quote_id, description, qty, unit_price, line_total, position) values
    ('${shopA}', '${q.id}', 'Custom A3 poster', 5, 299, 1495, 0)`);
  return q.id;
}

beforeAll(async () => {
  db = await emptyDb();
  as = asRole(db);
  await db.exec(`insert into auth.users values ('${A}', 'a@example.com', '{}'), ('${B}', 'b@example.com', '{}')`);
  for (const sql of readSql("migrations").map((m) => m.sql)) await db.exec(sql);
  for (const uid of [A, B]) {
    await as("authenticated", uid, `insert into businesses (name, upi_id) values ('Shop ${uid.slice(-1)}', 'shop@okbank')`);
    await as("authenticated", uid, `insert into leads (business_id, name, phone, email, language) select id, 'Asha Verma', '+91 98765 43210', 'asha@example.com', 'hinglish' from businesses`);
  }
  [{ id: shopA }] = await as<{ id: string }>("authenticated", A, "select id from businesses");
  [{ id: leadA }] = await as<{ id: string }>("authenticated", A, "select id from leads");
}, 60_000);

describe("products", () => {
  it("move from the old list into their own table, in order, with repeats and broken rows left out", async () => {
    const files = readSql("migrations");
    const at = files.findIndex((f) => f.name.includes("quotes_orders"));
    const old = await emptyDb();
    await old.exec(`insert into auth.users values ('${A}', 'a@example.com', '{}')`);
    for (const f of files.slice(0, at)) await old.exec(f.sql);
    await old.exec(`insert into businesses (owner_id, name, products) values ('${A}', 'Shop', '[
      {"name": "A3 poster", "price": 299, "unit": "print"}, {"name": " Framed ", "price": 1299.4, "unit": "piece"},
      {"name": "a3 poster", "price": 1, "unit": "x"}, {"name": "", "price": 5}, {"name": "No price"}, {"name": "Words", "price": "free"}, "junk"]')`);
    await old.exec(files[at].sql);
    expect((await old.query("select name, unit, unit_price, position, active from products order by position")).rows).toEqual([
      { name: "A3 poster", unit: "print", unit_price: 299, position: 0, active: true },
      { name: "Framed", unit: "piece", unit_price: 1299, position: 1, active: true },
    ]);
    expect((await old.query("select column_name from information_schema.columns where table_name = 'businesses' and column_name = 'products'")).rows).toEqual([]);
  }, 60_000);
});

describe("quotes", () => {
  it("refuse a line whose total isn't quantity times price, and totals that don't add up", async () => {
    const id = await sentQuote("Zz0000000000000000000a");
    await expect(as("authenticated", A, `insert into quote_items (business_id, quote_id, description, qty, unit_price, line_total) values ('${shopA}', '${id}', 'x', 2, 299, 600)`)).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", A, `update quotes set total = 1500 where id = '${id}'`)).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", A, `update quotes set discount = 2000, total = -505 where id = '${id}'`)).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", A, `update quotes set token = 'short' where id = '${id}'`)).rejects.toThrow(/check constraint/);
  });

  it("stay private to their business, and visitors can't read the tables", async () => {
    for (const table of ["products", "quotes", "quote_items", "orders", "order_events"]) {
      expect(await as("authenticated", B, `select * from ${table} where business_id = '${shopA}'`)).toEqual([]);
      await expect(as("anon", null, `select * from ${table}`)).rejects.toThrow(/permission denied/);
    }
    const [{ id: lead }] = await as<{ id: string }>("authenticated", B, "select id from leads");
    await expect(as("authenticated", B, `insert into quotes (business_id, lead_id, token, subtotal, total, valid_until) select id, '${leadA}', '${"x".repeat(22)}', 0, 0, now() from businesses`)).rejects.toThrow(/foreign key/);
    await expect(as("authenticated", A, `insert into orders (business_id, lead_id, total) values ('${shopA}', '${lead}', 5)`)).rejects.toThrow(/foreign key/);
  });

  it("show a visitor with the token only the public fields, exactly as the demo does", async () => {
    const id = await sentQuote(TOKEN);
    const [{ view }] = await as<{ view: Record<string, unknown> }>("anon", null, "select quote_by_token($1) as view", [TOKEN]);
    expect(view).toMatchObject({ status: "viewed", shop: "Shop a", upi_id: "shop@okbank", customer: "Asha", language: "hinglish", total: 1400, advance: 700, items: [{ description: "Custom A3 poster", qty: 5, unit_price: 299, line_total: 1495 }] });
    expect(JSON.stringify(view)).not.toMatch(/Verma|98765|asha@|owner|business_id|lead_id|token/);
    const [quote] = await as<Quote>("authenticated", A, `select *, valid_until::text, to_json(created_at)#>>'{}' as created_at from quotes where id = '${id}'`);
    const items = await as<QuoteItem>("authenticated", A, `select * from quote_items where quote_id = '${id}'`);
    expect(view).toEqual(JSON.parse(JSON.stringify(publicView({ ...quote, needed_by: null }, items, { name: "Shop a", upi_id: "shop@okbank", language: "english" }, { name: "Asha Verma", language: "hinglish" }, null))));
    expect(await as("anon", null, "select quote_by_token('AbCdEfGhIjKlMnOpQrStUw') as view")).toEqual([{ view: null }]);
  });

  it("hide drafts, and turn an old offer expired", async () => {
    await as("authenticated", A, `insert into quotes (business_id, lead_id, token, subtotal, total, valid_until) values ('${shopA}', '${leadA}', 'Dr0000000000000000000a', 0, 0, '2999-01-01')`);
    expect(await as("anon", null, "select quote_by_token('Dr0000000000000000000a') as view")).toEqual([{ view: null }]);
    expect(await as("anon", null, "select decide_quote('Dr0000000000000000000a', true) as status")).toEqual([{ status: null }]);
    await sentQuote("Ol0000000000000000000a", "2020-01-01");
    expect(await as("anon", null, "select quote_by_token('Ol0000000000000000000a')->>'status' as status")).toEqual([{ status: "expired" }]);
    expect(await as("anon", null, "select decide_quote('Ol0000000000000000000a', true) as status")).toEqual([{ status: "expired" }]);
  });

  it("make one order on yes, win the lead, and ignore a second answer", async () => {
    const id = await sentQuote("Ye0000000000000000000a");
    expect(await as("anon", null, "select decide_quote('Ye0000000000000000000a', true) as status")).toEqual([{ status: "accepted" }]);
    expect(await as("anon", null, "select decide_quote('Ye0000000000000000000a', false) as status")).toEqual([{ status: "accepted" }]);
    expect(await as("authenticated", A, `select status, total, paid, (select count(*)::int from order_events e where e.order_id = o.id) as events from orders o where quote_id = '${id}'`)).toEqual([{ status: "confirmed", total: 1400, paid: 0, events: 1 }]);
    expect(await as("authenticated", A, "select status, converted_at is not null as converted from leads")).toEqual([{ status: "won", converted: true }]);
    expect(await as("authenticated", A, "select body from lead_activities order by created_at")).toEqual([{ body: "Accepted the quote" }, { body: "Moved from new to won" }]);
    const [{ status }] = await as<{ status: string }>("anon", null, "select decide_quote('No0000000000000000000a', true) as status");
    expect(status).toBeNull();
  });

  it("let a customer who already bought order again, keeping the value of their first sale", async () => {
    await as("authenticated", A, `update leads set est_value = 999 where id = '${leadA}'`);
    const id = await sentQuote("Re0000000000000000000a");
    expect(await as("anon", null, "select decide_quote('Re0000000000000000000a', true) as status")).toEqual([{ status: "accepted" }]);
    expect(await as("authenticated", A, `select total from orders where quote_id = '${id}'`)).toEqual([{ total: 1400 }]);
    expect(await as("authenticated", A, "select status, est_value::int as value from leads")).toEqual([{ status: "won", value: 999 }]);
    expect(await as("authenticated", A, `select count(*)::int as n from lead_activities where body like 'Moved from%'`)).toEqual([{ n: 1 }]);
  });

  it("count a Razorpay payment once", async () => {
    const [{ id }] = await as<{ id: string }>("authenticated", A, "select id from orders");
    await as("authenticated", A, `insert into order_events (business_id, order_id, kind, amount, external_id) values ('${shopA}', '${id}', 'payment', 700, 'pay_1')`);
    await expect(as("authenticated", A, `insert into order_events (business_id, order_id, kind, amount, external_id) values ('${shopA}', '${id}', 'payment', 700, 'pay_1')`)).rejects.toThrow(/unique/);
    await expect(as("authenticated", A, `update orders set paid = 5000 where id = '${id}'`)).rejects.toThrow(/check constraint/);
  });
});
