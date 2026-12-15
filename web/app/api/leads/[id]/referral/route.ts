import { route } from "@/lib/api";
import { referralCode, referralLink } from "@/lib/services/after-sale";
import { siteUrl } from "@/lib/site";

/** The customer's referral link, made the first time it is asked for. */
export const POST = route<{ id: string }>(async ({ db, business }, _request, { id }) => {
  if (!(await db.get("leads", id))) return null;
  const code = await referralCode(db, id);
  return { code, link: referralLink(business, code, await siteUrl()) };
});
