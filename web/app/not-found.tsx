import Link from "next/link";
import { Logo } from "@/components/app/logo";

export default function NotFound() {
  return (
    <main className="relative isolate flex min-h-dvh flex-col justify-between gap-12 overflow-hidden bg-magenta p-6 text-white sm:p-12">
      <span className="halftone-disc absolute -right-[20vmin] -bottom-[20vmin] -z-10 aspect-square h-[95vmin] text-overprint" aria-hidden />
      <Link href="/" aria-label="GrowthLoop front page" className="w-fit rounded-md bg-white px-3 py-2 text-key"><Logo /></Link>
      <div>
        <h1 className="max-w-4xl text-[clamp(3.5rem,2rem+8vw,9rem)] leading-[0.84]">This page never went to print</h1>
        <p className="mt-6 max-w-md text-lg">The link may be old, or the address has a typo.</p>
        <Link href="/dashboard" className="mt-8 inline-flex h-12 items-center rounded-lg bg-white px-5 font-bold text-key outline-none hover:bg-yellow focus-visible:ring-3 focus-visible:ring-white">Go to the dashboard</Link>
      </div>
    </main>
  );
}
