/**
 * Links that open WhatsApp or an email app with the message already written.
 * The owner presses send there, so this needs no API and nothing goes out by itself.
 */

/** Digits with a country code, or null when this can't be a phone number. Ten digits are read as Indian. */
export function internationalNumber(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length > 10 && digits.length <= 15 ? digits : null;
}

/** Opens the chat with this person in Instagram. It can't carry a text, so the message is copied first. */
export const instagramLink = (username: string) => `https://ig.me/m/${username}`;

/** Without a number, WhatsApp asks who to send it to. Sample leads use that, because their numbers are invented. */
export function whatsappLink(phone: string | null, text: string): string | null {
  const number = phone === null ? "" : internationalNumber(phone);
  return number === null ? null : `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export const mailtoLink = (email: string, subject: string, body: string) =>
  // Email apps expect %20 for spaces and CRLF line breaks.
  `mailto:${encodeURIComponent(email).replaceAll("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, "\r\n"))}`;

/** A file name made from a title, safe on every system. */
export const fileName = (title: string) =>
  `${title.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "text"}.txt`;

/** Puts the lead's first name and product into a version. */
export const fill = (text: string, { name, interest }: { name: string; interest: string }) =>
  text.replaceAll("{name}", name.split(" ")[0]).replaceAll("{product}", interest ? interest[0].toLowerCase() + interest.slice(1) : "order");

export const GOALS = [
  "Say hello and find out what they need", "Get a reply", "Move them to a quote",
  "Get a decision on the quote", "Thank them and ask for a review", "Win them back",
] as const;

/** Sends needed, both versions together, before we suggest one. */
export const ENOUGH = 20;
