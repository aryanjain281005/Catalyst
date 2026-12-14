import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/app/logo";
import { ScoreDiscs } from "@/components/leads/score";
import { isDemoMode } from "@/lib/env";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (isDemoMode()) redirect("/dashboard");
  const { error } = await searchParams;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative isolate hidden overflow-hidden bg-yellow p-12 text-key lg:flex lg:flex-col lg:justify-between">
        <span className="halftone absolute right-0 bottom-0 -z-10 aspect-square h-[80%] text-[#ffb800]" aria-hidden />
        <Link href="/" aria-label="GrowthLoop front page" className="w-fit"><Logo /></Link>
        <ScoreDiscs fit={82} engagement={54} priority={71} className="my-8" />
        <div>
          <h1>Know who to call first</h1>
          <p className="mt-5 max-w-md text-lg">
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
