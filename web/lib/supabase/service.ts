import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/env";
import { freshFetch } from "./fetch";

/**
 * A Supabase client that can see every business. Only for the scheduled job, which checks its
 * own secret first, and for public enquiry forms, which go through lib/public-shop.ts.
 */
export function serviceClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is missing. Scheduled sending and enquiry forms need it.");
  return createClient(supabaseEnv().url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: freshFetch } });
}
