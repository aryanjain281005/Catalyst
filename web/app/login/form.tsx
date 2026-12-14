"use client";

import { useActionState, useState } from "react";
import { signIn, signUp, type AuthState } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ linkError }: { linkError: boolean }) {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <h2 className="text-3xl">{creating ? "Create your account" : "Sign in"}</h2>
      {linkError && !creating && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          That confirmation link has expired or was opened in another browser. Sign in, or create the account again for a new link.
        </p>
      )}
      <AuthForm key={String(creating)} creating={creating} />
      <p className="mt-6 text-sm text-muted-foreground">
        {creating ? "Already have an account?" : "New here?"}{" "}
        <button type="button" className="font-medium text-primary underline underline-offset-4" onClick={() => setCreating(!creating)}>
          {creating ? "Sign in" : "Create an account"}
        </button>
      </p>
    </>
  );
}

function AuthForm({ creating }: { creating: boolean }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(creating ? signUp : signIn, {});
  if (state.notice) return <p role="status" className="mt-6 rounded-md bg-accent p-4 text-sm text-accent-foreground">{state.notice}</p>;
  return (
    <form action={action} className="mt-8 grid gap-5">
      {creating && (
        <div className="grid gap-2">
          <Label htmlFor="name">Your name</Label>
          <Input id="name" name="name" autoComplete="name" required defaultValue={state.name} className="h-10 bg-card" />
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.email} className="h-10 bg-card" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password" name="password" type="password" required minLength={8}
          autoComplete={creating ? "new-password" : "current-password"} className="h-10 bg-card"
        />
        {creating && <p className="text-sm text-muted-foreground">At least 8 characters.</p>}
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} className="h-10">
        {pending ? "One moment…" : creating ? "Create account" : "Sign in"}
      </Button>
    </form>
  );
}
