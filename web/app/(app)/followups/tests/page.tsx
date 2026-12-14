import type { Metadata } from "next";
import Link from "next/link";
import { NewTest } from "@/components/followups/new-test";
import { TestCard } from "@/components/followups/test-card";
import { requireContext } from "@/lib/context";
import { ENOUGH } from "@/lib/outreach";
import { listTests } from "@/lib/services/message-tests";

export const metadata: Metadata = { title: "Message tests" };

export default async function TestsPage() {
  const { db, business } = await requireContext();
  const tests = await listTests(db);
  return (
    <div className="grid grid-cols-1 gap-8">
      <header>
        <Link href="/followups" className="text-sm font-semibold text-primary underline-offset-4 hover:underline">All follow-ups</Link>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <h1>Message tests</h1>
          <NewTest sample={business.is_demo} />
        </div>
        <p className="mt-2 max-w-prose text-muted-foreground">Write one message two ways. New drafts are split evenly between them, and after {ENOUGH} sends you see which one gets more replies.</p>
      </header>
      {tests.map((t) => <TestCard key={t.id} test={t} />)}
      {tests.length === 0 && <p className="max-w-prose py-10 text-muted-foreground">No tests yet. Start with the first message you send to new leads, because the most people get that one.</p>}
    </div>
  );
}
