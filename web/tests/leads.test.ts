import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseCsv, readLeads } from "@/lib/csv";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { Duplicate } from "@/lib/errors";
import { addNote, createLead, deleteLead, editLead, getLead, importLeads, leadEditSchema, listLeads, moveLead, newLeadSchema, scoreUnscored } from "@/lib/services/leads";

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
    expect(readLeads("name\nAsha")).toMatchObject({ error: expect.stringContaining("Email, Phone or Instagram") });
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
    const { lead, scored } = await createLead(db, newLeadSchema.parse({ name: "Asha", phone: "98765 43210", visits: 999, time_on_site: 1, pages_per_visit: 1 }));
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

  it.each([["98765 43210"], ["+91 98765-43210"], ["+1 (415) 555-0132"]])("accept the phone number %s", (phone) =>
    expect(newLeadSchema.parse({ name: "Asha", phone })).toMatchObject({ phone, email: null }));
  it.each([["12345"], ["phone"], ["1234567890123456"]])("refuse the phone number %s", (phone) =>
    expect(newLeadSchema.safeParse({ name: "Asha", email: "a@example.com", phone }).error!.issues[0].message).toMatch(/10 to 15 digits/));
  it("tidy an email, and treat placeholders as nothing at all", () => {
    expect(newLeadSchema.parse({ name: "Asha", email: "  Asha@Example.com ", phone: " N/A " })).toMatchObject({ email: "asha@example.com", phone: null });
    for (const none of ["n/a", "NA", "-", "none", "Nil", "not given", "", null, undefined]) {
      expect(newLeadSchema.safeParse({ name: "Asha", email: none, phone: none }).error!.issues[0].message).toMatch(/Add an email, a phone number/);
    }
  });

  it("are not added twice, unless the owner insists", async () => {
    const asha = newLeadSchema.parse({ name: "Asha", email: "asha@example.com", phone: "+91 98765 43210" });
    const { lead } = await createLead(db, asha);
    const again = newLeadSchema.parse({ name: "Asha R", phone: "09876543210" });
    const error = await createLead(db, again).catch((e) => e);
    expect(error).toBeInstanceOf(Duplicate);
    expect(error.lead.id).toBe(lead.id);
    await expect(createLead(db, newLeadSchema.parse({ name: "A", email: "ASHA@example.com" }))).rejects.toThrow(/already in your leads/);
    expect((await createLead(db, again, { anyway: true })).lead.id).not.toBe(lead.id);
  });

  it("are looked up by contact, never by reading the whole list", async () => {
    const asked: object[] = [];
    const watched: Db = { ...db, list: (table, query) => { if (table === "leads") asked.push(query ?? {}); return db.list(table, query); } };
    await createLead(watched, newLeadSchema.parse({ name: "Asha", phone: "9876543210" }));
    const rows = Array.from({ length: 250 }, (_, i) => ({ name: `Lead ${i}`, phone: `98000${String(i).padStart(5, "0")}` }));
    expect(await importLeads(watched, [...rows, rows[0], { name: "Asha", phone: "+91 98765-43210" }])).toMatchObject({ added: 250, duplicates: 2 });
    expect(asked.length).toBeGreaterThan(0);
    for (const query of asked) expect(query).toHaveProperty("in");
  });

  it("can be edited, keep what was not changed, and are scored again when it matters", async () => {
    const { lead } = await createLead(db, newLeadSchema.parse({ name: "Asha", phone: "9876543210", source: "whatsapp" }));
    const edit = (changes: object) => editLead(db, lead.id, leadEditSchema.parse(changes));
    const scores = async () => (await db.list("lead_scores", { eq: { lead_id: lead.id } })).length;
    expect(await edit({ name: "Asha Rao", est_value: "1200" })).toMatchObject({ name: "Asha Rao", est_value: 1200, phone: "9876543210", source: "whatsapp" });
    expect(await scores()).toBe(1);
    await edit({ source: "referral" });
    expect(await scores()).toBe(2);
    await expect(edit({ phone: "" })).rejects.toThrow(/Add an email, a phone number/);
    await expect(edit({ phone: "123" })).rejects.toThrow(/10 to 15/);
    expect(await edit({ email: "asha@example.com", phone: "n/a", status: "won" })).toMatchObject({ phone: null, status: "won", converted_at: expect.any(String) });
    for (const bad of [{}, { business_id: "x" }, { status: "gone" }]) expect(leadEditSchema.safeParse(bad).success).toBe(false);
    expect(await editLead(db, crypto.randomUUID(), { name: "x" })).toBeNull();
  });

  it("record why a lost lead was lost, from the fixed list only", async () => {
    const lead = (await db.list("leads", { eq: { status: "qualified" } }))[0];
    const edit = (changes: object) => editLead(db, lead.id, leadEditSchema.parse(changes));
    await expect(edit({ lost_reason: "price" })).rejects.toThrow(/Move it to Lost first/);
    expect(() => leadEditSchema.parse({ lost_reason: "too pricey" })).toThrow(/Choose a reason/);
    expect(await edit({ status: "lost", lost_reason: "price" })).toMatchObject({ status: "lost", lost_reason: "price" });
    expect(await edit({ lost_reason: "went_elsewhere" })).toMatchObject({ lost_reason: "went_elsewhere" });
    expect(await edit({ lost_reason: null })).toMatchObject({ lost_reason: null });
    await edit({ lost_reason: "timing" });
    expect(await edit({ status: "qualified" })).toMatchObject({ status: "qualified", lost_reason: null });
  });

  it("take their scores, timeline and follow-ups with them when deleted", async () => {
    const [sequence] = await db.list("sequences", { limit: 1 });
    const id = sequence.lead_id;
    expect(await deleteLead(db, id)).toEqual({ deleted: true });
    expect(await getLead(db, id)).toBeNull();
    for (const table of ["lead_scores", "lead_activities", "sequences", "followup_messages"] as const) expect(await db.list(table, { eq: { lead_id: id } })).toHaveLength(0);
    expect(await deleteLead(db, id)).toBeNull();
  });

  it("do nothing for ids that do not exist", async () => {
    const id = crypto.randomUUID();
    expect(await getLead(db, "not-an-id")).toBeNull();
    expect(await moveLead(db, id, "won")).toBeNull();
    expect(await addNote(db, id, "hello")).toBeNull();
  });
});
