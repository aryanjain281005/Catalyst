import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import { runAllDue } from "@/lib/services/scheduler";

const due = vi.hoisted(() => ({ shops: [] as unknown[] }));
vi.mock("@/lib/supabase/service", () => ({ serviceClient: () => ({}) }));
vi.mock("@/lib/data/supabase", () => ({ dueBusinesses: async () => due.shops }));
import { POST } from "@/app/api/cron/run-due/route";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
let business: Business;
beforeEach(async () => {
  const store = demoBusinessStore(createDemoStore(now));
  business = (await store.find())!;
  db = store.db(business.id);
  due.shops = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());
const call = (auth?: string) => POST(new Request("http://x/api/cron/run-due", { method: "POST", headers: auth ? { authorization: auth } : {} }));

describe("claim", () => {
  it("gives a row to exactly one caller", async () => {
    const [m] = await db.list("followup_messages", { eq: { status: "scheduled" }, limit: 1 });
    const tries = await Promise.all([1, 2, 3].map(() => db.claim("followup_messages", m.id, { status: "scheduled" }, { status: "sending" })));
    expect(tries.filter(Boolean)).toHaveLength(1);
    expect(await db.claim("followup_messages", crypto.randomUUID(), {}, { status: "sending" })).toBeNull();
  });
});

describe("the scheduled job", () => {
  it("handles every business, even when one has trouble", async () => {
    const broken = { ...db, list: async () => { throw new Error("down"); } } as Db;
    const later = new Date(now.getTime() + 60 * 86_400_000);
    const total = await runAllDue([{ db: broken, business }, { db, business }], later, null);
    expect(total).toMatchObject({ businesses: 2, errors: 1, failed: 0 });
    expect(total.sent).toBeGreaterThan(0);
    expect(total.ready).toBeGreaterThan(0);
    expect(await db.list("followup_messages", { eq: { status: "scheduled" } })).toHaveLength(0);
  });

  it("only answers someone who knows the secret", async () => {
    expect((await call("Bearer anything")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "s3cret");
    for (const auth of [undefined, "s3cret", "Bearer wrong!"]) expect((await call(auth)).status).toBe(401);
    due.shops = [{ db, business }];
    const ok = await call("Bearer s3cret");
    expect([ok.status, await ok.json()]).toEqual([200, expect.objectContaining({ businesses: 1, errors: 0 })]);
    vi.stubEnv("APP_MODE", "demo");
    expect((await call("Bearer s3cret")).status).toBe(401);
  });
});
