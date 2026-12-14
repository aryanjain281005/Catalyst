import { beforeEach, describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { filtersSchema, leadPage } from "@/lib/services/lead-list";
import { listLeads } from "@/lib/services/leads";

const now = new Date("2026-12-14T06:30:00Z");
let db: Db;
beforeEach(() => { db = demoBusinessStore(createDemoStore(now)).db("b"); });
const page = (params: object) => leadPage(db, filtersSchema.parse(params), now);

describe("the leads page", () => {
  it("sends 50 rows at a time, in priority order, and together they are every lead", async () => {
    const all = await listLeads(db, now);
    const first = await page({ status: "all" });
    expect(first.rows).toHaveLength(50);
    const rest = await Promise.all(Array.from({ length: first.pages - 1 }, (_, i) => page({ status: "all", page: String(i + 2) })));
    expect([first, ...rest].flatMap((p) => p.rows).map((l) => l.id)).toEqual(all.map((l) => l.id));
    expect(rest.at(-1)!.first + rest.at(-1)!.rows.length - 1).toBe(all.length);
    expect(first.total).toBe(all.length);
  });

  it("filters by stage, source, priority and words together", async () => {
    const { rows, found } = await page({ q: "POSTER", source: "instagram", band: "warm" });
    expect(found).toBeGreaterThan(0);
    for (const l of rows) expect([l.source, l.band, /poster/i.test(l.interest), l.status === "won" || l.status === "lost"]).toEqual(["instagram", "warm", true, false]);
    expect((await page({ q: "nobody has this name" })).found).toBe(0);
  });

  it("splits the board by stage, with true totals above a short list", async () => {
    const all = await listLeads(db, now);
    const { columns, rows } = await page({ view: "board" });
    expect(rows).toEqual([]);
    for (const c of columns) {
      const own = all.filter((l) => l.status === c.status);
      expect([c.count, c.value]).toEqual([own.length, own.reduce((s, l) => s + l.est_value, 0)]);
      expect(c.leads).toHaveLength(Math.min(25, own.length));
    }
    const wide = await page({ view: "board", show: "1000" });
    expect(wide.columns.reduce((s, c) => s + c.leads.length, 0)).toBe(all.length);
  });

  it("opens even when the address makes no sense", async () => {
    const odd = await page({ view: "x", status: "y", source: ["a", "b"], band: "z", page: "-4", show: "1e9" });
    expect(odd).toMatchObject({ page: 1, columns: [] });
    expect((await page({ page: "999" })).page).toBe(odd.pages);
  });
});
