import { afterEach, describe, expect, it, vi } from "vitest";
import { freshFetch } from "@/lib/supabase/fetch";

describe("database requests from the server", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("each carry their own abort signal, so Next.js never answers a read from memory", async () => {
    const seen: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => (seen.push(init?.signal), new Response("[]")));
    await freshFetch("https://db.example/rest/v1/actions", { method: "GET", headers: { a: "1" } });
    await freshFetch("https://db.example/rest/v1/actions", { method: "GET", headers: { a: "1" } });
    expect(seen[0]).toBeInstanceOf(AbortSignal);
    expect(seen[1]).toBeInstanceOf(AbortSignal);
    expect(seen[0]).not.toBe(seen[1]);
  });

  it("keep a signal the caller already gave, so timeouts still work", async () => {
    const own = new AbortController().signal;
    let got: AbortSignal | null | undefined;
    vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => ((got = init?.signal), new Response("[]")));
    await freshFetch("https://db.example/rest/v1/leads", { signal: own });
    expect(got).toBe(own);
  });
});
