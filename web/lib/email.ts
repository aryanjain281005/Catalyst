/** Real email through Resend, used only when both settings are there. Otherwise the owner sends from their own email app. */
export type Email = { id: string; to: string; subject: string; text: string };
export type Mailer = (email: Email) => Promise<void>;

export function mailer(): Mailer | null {
  const { RESEND_API_KEY: key, EMAIL_FROM: from } = process.env;
  if (!key || !from) return null;
  return async ({ id, to, subject, text }) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      // The same key twice never sends twice, even if we ask again after a crash.
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": id },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return;
    const reason = (await response.json().catch(() => null))?.message;
    throw new Error(`The email service refused this message${reason ? `: ${String(reason).slice(0, 200)}` : ` (${response.status})`}`);
  };
}
