import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Chat } from "@/components/copilot/chat";
import { buttonVariants } from "@/components/ui/button";
import { requireContext } from "@/lib/context";
import { getThread, listThreads } from "@/lib/copilot";

export const metadata: Metadata = { title: "Copilot" };

const SUGGESTIONS = [
  "Who should I contact first today?", "Write follow-ups for my two hottest quiet leads",
  "Which campaign made the most money?", "Plan a campaign for campus clubs before the January fests",
];
const ABOUT_LEAD = ["Where do we stand with this lead?", "Write two follow-ups to move them forward"];

const uuid = (value: unknown) => (z.uuid().safeParse(value).success ? (value as string) : null);

export default async function CopilotPage({ searchParams }: PageProps<"/copilot">) {
  const { db } = await requireContext();
  const params = await searchParams;
  const thread = uuid(params.thread);
  const lead_id = uuid(params.lead);
  const [turns, threads, lead] = await Promise.all([thread ? getThread(db, thread) : [], listThreads(db), lead_id ? db.get("leads", lead_id) : null]);
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_15rem] xl:gap-10">
      <div className="min-w-0">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-4xl">Growth Copilot</h1>
          {turns.length > 0 && <Link href="/copilot" className={buttonVariants({ variant: "outline" })}>New chat</Link>}
        </header>
        <Chat thread={thread} turns={turns} suggestions={lead ? ABOUT_LEAD : SUGGESTIONS} lead={lead && { id: lead.id, name: lead.name }} />
      </div>
      {threads.length > 0 && (
        <nav aria-label="Recent chats" className="order-first xl:order-none xl:pt-2">
          <details className="xl:hidden"><summary className="cursor-pointer text-sm font-medium text-primary">Recent chats</summary><Threads threads={threads} current={thread} /></details>
          <div className="hidden xl:sticky xl:top-10 xl:block"><h2 className="text-lg">Recent chats</h2><Threads threads={threads} current={thread} /></div>
        </nav>
      )}
    </div>
  );
}

function Threads({ threads, current }: { threads: { id: string; title: string }[]; current: string | null }) {
  return (
    <ul className="mt-2 grid gap-1 text-sm">
      {threads.map((t) => <li key={t.id}><Link href={`/copilot?thread=${t.id}`} aria-current={t.id === current ? "page" : undefined} className="line-clamp-2 rounded-md px-2 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground aria-[current]:bg-accent aria-[current]:text-accent-foreground">{t.title}</Link></li>)}
    </ul>
  );
}
