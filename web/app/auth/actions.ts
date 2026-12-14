"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isDemoMode } from "@/lib/env";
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

export async function signOut() {
  if (!isDemoMode()) await (await createClient()).auth.signOut();
  redirect("/login");
}
