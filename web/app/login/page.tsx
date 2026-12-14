import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/app/logo";
import { isDemoMode } from "@/lib/env";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (isDemoMode()) redirect("/dashboard");
  const { error } = await searchParams;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-sidebar p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Logo />
        <svg viewBox="0 0 520 320" className="absolute top-1/2 left-1/2 w-[125%] -translate-x-1/2 -translate-y-[62%]" aria-hidden>
          <circle cx="190" cy="160" r="130" fill="#00aeda" />
          <circle cx="330" cy="160" r="130" fill="#e8327c" />
          <path d="M260 50.5a130 130 0 0 1 0 219 130 130 0 0 1 0-219Z" fill="#6a56e0" />
        </svg>
        <div className="relative max-w-lg">
          <h1 className="text-5xl leading-[1.02]">Know who to call first, and what to say.</h1>
          <p className="mt-4 max-w-md text-sidebar-foreground">
            Every lead gets two scores: how well they fit, and how interested they are right now. Where the two overlap, start there.
          </p>
        </div>
      </section>
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <Logo className="mb-10 lg:hidden" />
          <LoginForm linkError={error === "link"} guest={process.env.GUEST_DEMO === "true"} />
        </div>
      </section>
    </main>
  );
}
