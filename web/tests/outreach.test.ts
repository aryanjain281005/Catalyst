import { afterEach, describe, expect, it, vi } from "vitest";
import { mailer } from "@/lib/email";
import { fileName, internationalNumber, mailtoLink, whatsappLink } from "@/lib/outreach";

describe("phone numbers", () => {
  it.each([
    ["9876543210", "919876543210"], ["98765 43210", "919876543210"], ["+91 98765-43210", "919876543210"], ["09876543210", "919876543210"],
    ["0091 9876543210", "919876543210"], ["+1 (415) 555-0132", "14155550132"],
    ["12345", null], ["", null], ["987654321", null], ["1234567890123456", null],
  ])("reads %s as %s", (phone, expected) => expect(internationalNumber(phone)).toBe(expected));
});

describe("links", () => {
  it("opens the right chat with the text filled in", () =>
    expect(whatsappLink("98765 43210", "Hi Riya, 50% is ₹500 & ready?\nOK")).toBe("https://wa.me/919876543210?text=Hi%20Riya%2C%2050%25%20is%20%E2%82%B9500%20%26%20ready%3F%0AOK"));
  it("gives no link for a number that can't be right", () => expect(whatsappLink("123", "Hi")).toBeNull());
  it("lets the owner choose the chat when there is no number", () => expect(whatsappLink(null, "Hi")).toBe("https://wa.me/?text=Hi"));
  it("writes an email with a subject, and can't be tricked into adding fields", () => {
    const url = new URL(mailtoLink("a@example.com", "Your poster & frame", "Hi\nBye"));
    expect(url.pathname).toBe("a@example.com");
    expect(Object.fromEntries(url.searchParams)).toEqual({ subject: "Your poster & frame", body: "Hi\r\nBye" });
    expect(mailtoLink("a@example.com?bcc=b@example.com", "s", "b")).not.toContain("?bcc=");
  });
  it("names files after the title", () => {
    expect(fileName("Dorm walls: 5 ideas!")).toBe("dorm-walls-5-ideas.txt");
    expect(fileName("!!!")).toBe("text.txt");
  });
});

describe("real email", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const email = { id: "m1", to: "a@example.com", subject: "Hi", text: "Hello" };
  it("is off unless both settings are there", () => {
    vi.stubEnv("RESEND_API_KEY", "x");
    vi.stubEnv("EMAIL_FROM", "");
    expect(mailer()).toBeNull();
  });
  it("sends once per message and explains a refusal", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("EMAIL_FROM", "shop@example.com");
    const replies = [Response.json({ id: "1" }), Response.json({ message: "The domain is not verified" }, { status: 403 })];
    const fetched = vi.fn(async () => replies.shift()!);
    vi.stubGlobal("fetch", fetched);
    await mailer()!(email);
    const [, request] = fetched.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(request.headers["idempotency-key"]).toBe("m1");
    expect(JSON.parse(request.body)).toEqual({ from: "shop@example.com", to: ["a@example.com"], subject: "Hi", text: "Hello" });
    await expect(mailer()!(email)).rejects.toThrow(/domain is not verified/);
  });
});
