"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isDemoMode } from "@/lib/env";
import { allowGuest } from "@/lib/limits";
import { supabaseBusinessStore } from "@/lib/data/supabase";
import { createSampleBusiness } from "@/lib/services/business";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; notice?: string; email?: string; name?: string };

const credentials = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters for your password"),
});

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "");
  const parsed = credentials.safeParse({ email, password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };
  const { error } = await (await createClient()).auth.signInWithPassword(parsed.data);
  if (error) {
    return {
      email,
      error: error.code === "email_not_confirmed"
        ? "Confirm your email first. The link is in your inbox."
        : error.code === "invalid_credentials" ? "That email and password don't match." : error.message,
    };
  }
  redirect("/dashboard");
}

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "");
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Enter your name", email };
  const parsed = credentials.safeParse({ email, password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email, name };
  const origin = (await headers()).get("origin") ?? "http://localhost:3000";
  const { data, error } = await (await createClient()).auth.signUp({
    ...parsed.data,
    options: { data: { full_name: name }, emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) return { error: error.message, email, name };
  if (!data.session) return { notice: `We sent a confirmation link to ${email}. Open it in this browser to continue.` };
  redirect("/onboarding");
}

/** Gives a visitor their own private copy of the sample business, without an account. Needs anonymous sign-ins in Supabase. */
export async function startGuestDemo(): Promise<{ error: string } | void> {
  if (process.env.GUEST_DEMO !== "true") return { error: "The guest demo is switched off here. Create an account instead." };
  const client = await createClient();
  const { data } = await client.auth.getUser();
  if (!data.user) {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    if (!allowGuest(ip)) return { error: "Many demos were just opened from your network. Try again in an hour, or create an account." };
    const { error } = await client.auth.signInAnonymously({ options: { data: { full_name: "Guest" } } });
    if (error) {
      console.error("Guest sign-in failed", error);
      return { error: "The guest demo can't start right now. Try again in a few minutes, or create an account." };
    }
  }
  const store = supabaseBusinessStore(client);
  try {
    if (!(await store.find())) await createSampleBusiness(store);
  } catch (error) {
    console.error("Loading the guest demo failed", error);
    return { error: "The sample business could not be loaded. Try again." };
  }
  redirect("/dashboard");
}

export async function signOut() {
  if (!isDemoMode()) await (await createClient()).auth.signOut();
  redirect("/login");
}
