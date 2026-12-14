import Link from "next/link";

export default function LeadNotFound() {
  return (
    <div className="max-w-md py-16">
      <h1 className="text-3xl">We can&rsquo;t find that lead</h1>
      <p className="mt-2 mb-6 text-muted-foreground">It may have been deleted, or the link may be wrong.</p>
      <Link href="/leads" className="font-medium text-primary underline underline-offset-4">See all leads</Link>
    </div>
  );
}
