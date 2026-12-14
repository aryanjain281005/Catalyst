import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/app/logo";
import { ProfileForm } from "@/components/app/profile-form";
import { getSession } from "@/lib/context";
import { SampleButton } from "./sample-button";

export const metadata: Metadata = { title: "Set up your business" };

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await session.store.find()) redirect("/dashboard");
  return (
    <main className="mx-auto max-w-3xl p-6 py-10 lg:py-14">
      <Logo />
      <h1 className="mt-12 text-4xl">Tell us about your business</h1>
      <p className="mt-3 max-w-xl text-muted-foreground">
        Everything the AI writes for you starts from these answers: what you sell, who buys it and how you sound.
      </p>
      <div className="my-8 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-accent p-5">
        <p className="max-w-md text-sm text-accent-foreground">
          Just looking around? Start with IMPOSTER, a sample poster shop with a month of invented leads and campaigns.
        </p>
        <SampleButton />
      </div>
      <ProfileForm next="/dashboard" submitLabel="Create business" />
    </main>
  );
}
