import { createHmac, timingSafeEqual } from "node:crypto";

const same = (given: string, expected: string) => {
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Meta asks once, when the address is added, and wants its own challenge back. */
export const challengeFor = (params: URLSearchParams, token: string) =>
  params.get("hub.mode") === "subscribe" && same(params.get("hub.verify_token") ?? "", token) ? params.get("hub.challenge") : null;

/** Meta signs the exact bytes it sends with the app secret. */
export const signatureFor = (body: string, secret: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
export const isFromMeta = (body: string, signature: string | null, secret: string) => same(signature ?? "", signatureFor(body, secret));
