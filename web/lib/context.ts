import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { demoBusinessStore, demoStore } from "@/lib/data/demo";
import type { BusinessStore, Db } from "@/lib/data/provider";
import { supabaseBusinessStore } from "@/lib/data/supabase";
import type { Business } from "@/lib/data/types";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type User = { name: string; email: string };
export type Context = { mode: "demo" | "live"; user: User; business: Business; store: BusinessStore; db: Db };

/** The signed-in user and their business store, or null when signed out. */
export const getSession = cache(async () => {
  await connection(); // Without this, demo builds freeze pages at build time.
  if (isDemoMode()) {
    return { mode: "demo" as const, user: { name: "Demo owner", email: "demo@example.com" }, store: demoBusinessStore(demoStore()) };
  }
  const client = await createClient();
  const { data } = await client.auth.getClaims();
  if (!data) return null;
  const { email = "", user_metadata } = data.claims;
  return {
    mode: "live" as const,
    user: { name: String(user_metadata?.full_name || email), email },
    store: supabaseBusinessStore(client),
  };
});

/** For pages inside the app: redirects until the user is signed in and set up. */
export const requireContext = cache(async (): Promise<Context> => {
  const session = await getSession();
  if (!session) redirect("/login");
  const business = await session.store.find();
  if (!business) redirect("/onboarding");
  return { ...session, business, db: session.store.db(business.id) };
});
