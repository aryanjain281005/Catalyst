import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseCsv, readLeads } from "@/lib/csv";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { addNote, createLead, getLead, importLeads, listLeads, moveLead, newLeadSchema, scoreUnscored } from "@/lib/services/leads";

let db: Db;
const service = vi.fn();
const up = async (_: string, init: RequestInit) =>
  Response.json({
    model_version: "test",
    scores: JSON.parse(init.body as string).leads.map((l: { id: string }) => ({ id: l.id, fit_score: 50, basis: "website_and_source", contributions: [{ feature: "visits", impact: 0.2 }] })),
  });
beforeEach(() => {
  db = demoBusinessStore(createDemoStore()).db("b");
  service.mockReset().mockImplementation(up);
  vi.stubGlobal("fetch", service);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("CSV reading", () => {
  it("handles quotes, line breaks inside cells, blank lines and a byte order mark", () =>
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi""\nthere"\r\n\r\n1,2')).toEqual([["a", "b"], ["x, y", 'say "hi"\nthere'], ["1", "2"]]));
  it("detects semicolons", () => expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]));
  it("matches headings, sources and rupee amounts", () => {
    const result = readLeads("Full Name,E-mail,Lead Source,Budget\nAsha Rao,ASHA@example.com,Reference,\"₹1,200\"\nB,b@example.com,Billboard,");
    expect(result).toMatchObject({ rows: [{ name: "Asha Rao", source: "referral", est_value: "1200" }, { source: "import", est_value: undefined }] });
  });
  it("says what is missing", () => {
    expect(readLeads("email\na@example.com")).toMatchObject({ error: expect.stringContaining("Name column") });
    expect(readLeads("name\nAsha")).toMatchObject({ error: expect.stringContaining("Email or Phone") });
    expect(readLeads("name,email")).toMatchObject({ error: expect.stringContaining("no rows") });
  });
});

describe("leads", () => {
  it("are listed with the highest priority first", async () => {
    const scores = (await listLeads(db)).map((l) => l.priority!);
    expect(scores).toEqual(scores.toSorted((a, b) => b - a));
  });

  it("import good rows, skip duplicates and report bad rows", async () => {
    const before = (await listLeads(db)).length;
    const result = await importLeads(db, [
      { name: "New Person", email: "new@example.com" },
      { name: "Same Person", email: "NEW@example.com" },
      { name: "", email: "x@example.com" },
      { name: "No contact" },
    ]);
    expect(result).toMatchObject({ added: 1, duplicates: 1, scored: true, problems: [{ row: 3 }, { row: 4 }] });
    expect(await listLeads(db)).toHaveLength(before + 1);
  });

  it("keep unknown website numbers unknown instead of calling them zero", () => {
    const parse = (extra: object) => newLeadSchema.parse({ name: "Asha", phone: "9876543210", ...extra });
    expect(parse({})).toMatchObject({ visits: null, time_on_site: null, pages_per_visit: null });
    expect(parse({ visits: "" })).toMatchObject({ visits: null });
    expect(parse({ visits: "0", time_on_site: "12.6", pages_per_visit: 2.5 })).toMatchObject({ visits: 0, time_on_site: 13, pages_per_visit: 2.5 });
  });

  it("added by hand get the model's source-only score, even when the service is down", async () => {
    service.mockRejectedValue(new Error("down"));
    const { lead, scored } = await createLead(db, newLeadSchema.parse({ name: "Asha", phone: "9876543210", source: "whatsapp" }));
    expect(scored).toBe(true);
    const { score } = (await getLead(db, lead.id))!;
    expect(score!.basis).toBe("source_only");
    expect(score!.contributions.map((c) => c.feature).toSorted()).toEqual(["do_not_email", "source"]);
  });

  it("are saved even when scoring is down, and can be scored later", async () => {
    service.mockRejectedValue(new Error("down"));
    const { lead, scored } = await createLead(db, newLeadSchema.parse({ name: "Asha", phone: "12345", visits: 999, time_on_site: 1, pages_per_visit: 1 }));
    expect(scored).toBe(false);
    expect((await getLead(db, lead.id))!.lead.priority).toBeNull();
    service.mockImplementation(up);
    expect(await scoreUnscored(db)).toBe(1);
    expect((await getLead(db, lead.id))!.lead.fit).toBe(50);
  });

  it("record stage changes, and stamp or clear the conversion date", async () => {
    const lead = (await listLeads(db)).find((l) => l.status === "new")!;
    expect((await moveLead(db, lead.id, "won"))!.converted_at).not.toBeNull();
    expect((await moveLead(db, lead.id, "proposal"))!.converted_at).toBeNull();
    expect((await getLead(db, lead.id))!.activities.filter((a) => a.type === "status_changed")).toHaveLength(2);
  });

  it("do nothing for ids that do not exist", async () => {
    const id = crypto.randomUUID();
    expect(await getLead(db, "not-an-id")).toBeNull();
    expect(await moveLead(db, id, "won")).toBeNull();
    expect(await addNote(db, id, "hello")).toBeNull();
  });
});
