import "server-only";
import { demoBusinessStore, demoStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { businessBySlug } from "@/lib/data/supabase";
import type { Business } from "@/lib/data/types";
import { isDemoMode } from "@/lib/env";
import { isSlug } from "@/lib/slug";
import { serviceClient } from "@/lib/supabase/service";

/** Enquiry forms have no signed-in user, so on a live site they need the server's own key. */
export const formsOpen = () => isDemoMode() || Boolean(process.env.SUPABASE_SECRET_KEY);

/**
 * The business behind a public form address. A visitor must only ever see its name, its
 * products and the name of the campaign they came from, and may only add an enquiry.
 */
export async function publicShop(slug: string): Promise<{ business: Business; db: Db } | null> {
  if (!isSlug(slug) || !formsOpen()) return null;
  if (!isDemoMode()) return businessBySlug(serviceClient(), slug);
  const store = demoBusinessStore(demoStore());
  const business = await store.find();
  return business?.public_slug === slug ? { business, db: store.db(business.id) } : null;
}
