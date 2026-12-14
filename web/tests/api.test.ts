import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { BusinessStore } from "@/lib/data/provider";

const session = vi.hoisted(() => ({ store: null as unknown }));
vi.mock("@/lib/context", () => ({ getSession: async () => ({ store: session.store }) }));
import { DELETE, PATCH } from "@/app/api/leads/[id]/route";
import { POST } from "@/app/api/leads/route";

let store: BusinessStore;
beforeEach(() => {
  session.store = store = demoBusinessStore(createDemoStore());
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
const request = (method: string, body?: object) => new Request("http://x/api", { method, body: body && JSON.stringify(body) });
const at = (id: string) => ({ params: Promise.resolve({ id }) });
const none = { params: Promise.resolve({}) };
const reply = async (r: Response) => [r.status, await r.json()];

describe("lead routes", () => {
  it("answer a duplicate with 409 and the lead that is already there", async () => {
    const asha = { name: "Asha", phone: "9876543210", source: "whatsapp" };
    const [status, { lead }] = await reply(await POST(request("POST", asha), none));
    expect(status).toBe(200);
    expect(await reply(await POST(request("POST", { ...asha, name: "Asha R" }), none))).toEqual([409, { error: expect.stringContaining("already"), duplicate: { id: lead.id, name: "Asha" } }]);
    expect((await POST(request("POST", { ...asha, anyway: true }), none)).status).toBe(200);
  });

  it("edit, refuse a bad phone number, and delete", async () => {
    const [lead] = await store.db("b").list("leads", { limit: 1 });
    expect(await reply(await PATCH(request("PATCH", { name: "New name" }), at(lead.id)))).toEqual([200, expect.objectContaining({ name: "New name" })]);
    expect(await reply(await PATCH(request("PATCH", { phone: "123" }), at(lead.id)))).toEqual([400, { error: expect.stringContaining("10 to 15") }]);
    expect((await DELETE(request("DELETE"), at(lead.id))).status).toBe(200);
    expect((await DELETE(request("DELETE"), at(lead.id))).status).toBe(404);
  });
});

describe("a bad id", () => {
  const api = join(__dirname, "../app/api");
  const routes = readdirSync(api, { recursive: true, encoding: "utf8" }).filter((f) => f.includes("[id]") && f.endsWith("route.ts"));
  it.each(routes)("gets 404 from %s", async (file) => {
    const handlers = await import(join(api, file)) as Record<string, (r: Request, p: object) => Promise<Response>>;
    const methods = ["GET", "POST", "PATCH", "PUT", "DELETE"].filter((m) => m in handlers);
    expect(methods.length).toBeGreaterThan(0);
    for (const m of methods) expect((await handlers[m](request(m, m === "GET" ? undefined : {}), at("1 or 1=1"))).status, m).toBe(404);
  });
});
