import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto grid max-w-xl justify-items-start gap-5 p-6 py-16">
      <Logo />
      <h1 className="mt-8 text-4xl">This page doesn&rsquo;t exist</h1>
      <p className="text-muted-foreground">The link may be old, or the address has a typo.</p>
      <Link href="/dashboard" className={buttonVariants({ size: "lg" })}>Go to the dashboard</Link>
    </main>
  );
}
