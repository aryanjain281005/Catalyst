/** A UPI ID like shop@okbank. */
export const UPI_ID = /^[A-Za-z0-9._-]{2,255}@[A-Za-z][A-Za-z0-9.]{1,63}$/;

/**
 * The link every UPI app opens, with the amount and a note filled in. The QR code holds the same
 * text. Nothing comes back from it, so the owner confirms the payment themself.
 */
export function upiLink({ vpa, name, amount, note }: { vpa: string; name: string; amount: number; note: string }) {
  if (!UPI_ID.test(vpa) || !(amount > 0)) return null;
  const params = new URLSearchParams({ pa: vpa, pn: name.slice(0, 50), am: amount.toFixed(2), cu: "INR", tn: note.slice(0, 50) });
  return `upi://pay?${params.toString().replaceAll("+", "%20")}`;
}
