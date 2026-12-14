"use client";

import { DeleteButton } from "@/components/app/delete-button";
import { RecordedTag } from "@/components/app/recorded";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import type { Version } from "@/lib/data/types";
import { label, langOf } from "@/lib/format";
import { ENOUGH } from "@/lib/outreach";
import type { TestView } from "@/lib/services/message-tests";

const INK: Record<Version, string> = { a: "bg-cyan", b: "bg-magenta" };

export function TestCard({ test: t }: { test: TestView }) {
  const [pending, run] = useAction();
  const end = (winner: Version | null, done: string) => run(async () => {
    await api(`/api/message-tests/${t.id}`, "PATCH", { action: "end", winner });
    return done;
  });
  const other = t.better === "a" ? t.b : t.a;
  const better = t.better && t[t.better];
  return (
    <article className="sheet p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl">{t.goal}</h2>
          <p className="text-sm text-muted-foreground">Message {t.step} on {label(t.channel)}{t.created_by === "demo" && ", sample data"}</p>
          {t.recorded && <RecordedTag className="mt-1.5" />}
        </div>
        <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${t.status === "running" ? "bg-accent text-accent-foreground" : "bg-secondary"}`}>{t.status === "running" ? "Running" : t.winner ? `Ended, using ${t.winner.toUpperCase()}` : "Ended"}</span>
      </header>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {(["a", "b"] as const).map((v) => {
          const { sent, replied, rate } = t[v];
          const subject = t[`subject_${v}`];
          return (
            <section key={v} aria-label={`Version ${v.toUpperCase()}`} className="grid content-start gap-3 rounded-lg bg-card p-4">
              <div className="flex items-end justify-between gap-3">
                <p className="font-semibold">Version {v.toUpperCase()}</p>
                <p className="text-right"><span className="figure block text-5xl">{rate === null ? "–" : `${rate}%`}</span><span className="text-sm text-muted-foreground tabular-nums">{replied} of {sent} replied</span></p>
              </div>
              <div className="h-2.5 rounded-full bg-secondary" aria-hidden><div className={`h-full rounded-full ${INK[v]}`} style={{ width: `${rate ?? 0}%` }} /></div>
              <div lang={langOf(t[`body_${v}`])} className="text-sm">{subject && <p className="mb-1 font-semibold">{subject}</p>}<p className="whitespace-pre-line">{t[`body_${v}`]}</p></div>
            </section>
          );
        })}
      </div>

      {t.status === "running" && (better ? (
        <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg bg-yellow p-4 text-key">
          <p className="min-w-60 flex-1"><strong>Version {t.better!.toUpperCase()} gets more replies: {better.rate}% against {other.rate}%.</strong> {t.chance! >= 95 ? `We're ${t.chance}% sure that isn't luck.` : `We're ${t.chance}% sure that isn't luck, so a few more sends would help.`}</p>
          <Button disabled={pending} onClick={() => end(t.better, `New drafts now use version ${t.better!.toUpperCase()}`)}>Use version {t.better!.toUpperCase()}</Button>
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">{t.total < ENOUGH ? `${t.total} of ${ENOUGH} sends so far. After that we suggest one.` : "Both versions get the same share of replies so far."}</p>
      ))}
      {t.status === "ended" && t.winner && <p className="mt-4 text-sm">Every new draft for this message starts with version {t.winner.toUpperCase()}.</p>}

      <footer className="-mb-2 -ml-3 mt-3 flex flex-wrap gap-1">
        {t.status === "running" && <Button variant="ghost" size="sm" disabled={pending} onClick={() => end(null, "Test ended")}>End test</Button>}
        {t.status === "ended" && t.winner && <Button variant="ghost" size="sm" disabled={pending} onClick={() => end(null, "AI writes this message again")}>Stop using it</Button>}
        <DeleteButton label="Delete" variant="ghost" size="sm" question="Delete this test and its counts? Messages already sent stay." pending={pending} onDelete={() => run(async () => { await api(`/api/message-tests/${t.id}`, "DELETE"); return "Test deleted"; })} />
      </footer>
    </article>
  );
}
