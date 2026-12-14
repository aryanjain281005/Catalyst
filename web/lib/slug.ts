/** Addresses and codes people can read out. */
const ascii = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** "Riya's Café" becomes "riyas-cafe-4f2a1c". The ending keeps two shops with one name apart. */
export const newSlug = (name: string) =>
  `${ascii(name).replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "shop"}-${crypto.randomUUID().slice(0, 6)}`;
export const isSlug = (s: string) => /^[a-z0-9][a-z0-9-]{1,59}$/.test(s);

/** A short campaign code from its name: "Fest season bulk prints" becomes "FEST", or "FEST2" when that is taken. */
export function campaignCode(name: string, taken: string[]): string {
  const word = ascii(name).split(/[^a-z0-9]+/).find((w) => w.length >= 3 && !["the", "and", "for", "our", "new"].includes(w)) ?? "promo";
  const code = word.slice(0, 9).toUpperCase();
  for (let n = 1; ; n++) if (!taken.includes(n === 1 ? code : `${code}${n}`)) return n === 1 ? code : `${code}${n}`;
}
