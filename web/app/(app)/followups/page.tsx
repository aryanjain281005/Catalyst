import type { Metadata } from "next";
import Link from "next/link";
import { DownloadCsv } from "@/components/app/download-csv";
import { DraftButton } from "@/components/followups/draft-button";
import { SendDue } from "@/components/followups/send-due";
import { SequenceCard } from "@/components/followups/sequence-card";
import { BandTag } from "@/components/leads/score";
import { requireContext } from "@/lib/context";
import { ago } from "@/lib/format";
import { followupBoard } from "@/lib/services/followups";

export const metadata: Metadata = { title: "Follow-ups" };

const TABS = {
  drafts: { name: "To approve", empty: "No drafts are waiting for you. Pick a quiet lead and let AI write the first version." },
  ready: { name: "Send now", empty: "Nothing is due. A WhatsApp or LinkedIn message lands here when its time comes, ready for your click." },
  running: { name: "Running", empty: "Nothing is scheduled. Approve a draft and it will show here." },
  finished: { name: "Finished", empty: "Follow-ups land here once every message is sent, someone replies, or you stop them." },
} as const;
type Tab = keyof typeof TABS;

export default async function FollowupsPage({ searchParams }: PageProps<"/followups">) {
  const { db, business } = await requireContext();
  const board = await followupBoard(db, business);
  const { tab: asked } = await searchParams;
  const tab: Tab = typeof asked === "string" && Object.hasOwn(TABS, asked) ? (asked as Tab) : "drafts";
  const shown = board[tab];
  return (
    <div className="grid grid-cols-1 gap-8">
      <SendDue due={board.overdue} />
      <header>
        <h1>{tab === "ready" && board.ready.length > 0 ? `${board.ready.length} follow-up${board.ready.length === 1 ? "" : "s"} to send now` : board.drafts.length > 0 ? `${board.drafts.length} follow-up${board.drafts.length === 1 ? "" : "s"} to approve` : "No follow-ups to approve"}</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">AI writes, you approve. Send an approved message from WhatsApp or your email app with one click, and it shows on the lead&rsquo;s timeline. <Link href="/followups/tests" className="font-semibold text-primary underline-offset-4 hover:underline">Compare two versions of a message</Link></p>
        <p className="mt-2"><DownloadCsv href="/api/export/followups">Download all follow-ups as CSV</DownloadCsv></p>
      </header>
      <div className="grid grid-cols-1 gap-12 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label={TABS[tab].name} className="grid grid-cols-1 content-start gap-4">
          <nav aria-label="Follow-up status" className="flex gap-6 overflow-x-auto border-b-2">
            {(Object.keys(TABS) as Tab[]).map((key) => (
              <Link key={key} href={`/followups?tab=${key}`} aria-current={key === tab ? "page" : undefined}
                className="-mb-0.5 shrink-0 border-b-[3px] border-transparent pb-2.5 font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground">
                {TABS[key].name} <span className="tabular-nums">{board[key].length}</span>
              </Link>
            ))}
          </nav>
          {shown.map((s) => <SequenceCard key={s.id} sequence={s} />)}
          {shown.length === 0 && <p className="max-w-prose py-10 text-muted-foreground">{TABS[tab].empty}</p>}
        </section>
        <section aria-labelledby="quiet">
          <h2 id="quiet">Gone quiet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {board.quietCount === 0 ? "Everyone open has heard from you in the last 3 days." : `${board.quietCount} open ${board.quietCount === 1 ? "lead hasn't" : "leads haven't"} heard from you in 3 days. Highest priority first.`}
          </p>
          <ul className="mt-4 grid gap-3">
            {board.quiet.map((l) => (
              <li key={l.id} className="sheet p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/leads/${l.id}`} className="font-semibold underline-offset-4 hover:underline">{l.name}</Link>
                    <p className="text-sm text-muted-foreground">{l.interest}</p>
                    <p className="text-sm text-muted-foreground">{l.last_contacted_at ? `Contacted ${ago(l.last_contacted_at)}` : "Never contacted"}</p>
                  </div>
                  <span className="figure text-5xl text-overprint">{l.priority ?? "–"}</span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2"><BandTag band={l.band} /><DraftButton lead={l} variant="outline" /></div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
