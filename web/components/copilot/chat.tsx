"use client";

import { ArrowUp, Check, LoaderCircle, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Poster } from "@/components/app/poster";
import { RecordedTag } from "@/components/app/recorded";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/lib/client-api";
import type { CopilotEvent, Step, Turn } from "@/lib/copilot";
import { ToolCard } from "./cards";

type Props = { thread: string | null; turns: Turn[]; suggestions: string[]; lead: { id: string; name: string } | null };

/** Reads the answer as it streams in: one JSON event per line. */
async function* events(response: Response): AsyncGenerator<CopilotEvent> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (rest + (value ?? "")).split("\n");
    rest = done ? "" : lines.pop()!;
    for (const l of lines) if (l) yield JSON.parse(l);
    if (done) return;
  }
}

export function Chat({ thread, turns, suggestions, lead }: Props) {
  const router = useRouter();
  const [live, setLive] = useState<(Turn & { thread: string; busy: boolean }) | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  // Once the saved chat includes the live question, or the person opened another chat, the saved copy takes over.
  if (live && !live.busy && (turns.some((t) => t.id === live.id) || (thread !== null && thread !== live.thread))) setLive(null);
  const shown = live && !turns.some((t) => t.id === live.id) ? [...turns, live] : turns;
  const busy = live?.busy ?? false;

  const progress = live ? `${live.id} ${live.steps.length} ${live.answer}` : "";
  useEffect(() => {
    if (progress) end.current?.scrollIntoView({ block: "end" });
  }, [progress]);

  const ask = async (question: string) => {
    if (busy || !question.trim()) return;
    const id = crypto.randomUUID();
    const thread_id = thread ?? crypto.randomUUID();
    setError("");
    setDraft("");
    setLive({ id, thread: thread_id, question, steps: [], answer: "", recorded: false, busy: true });
    const change = (f: (t: Turn) => Partial<Turn>) => setLive((t) => (t?.id === id ? { ...t, ...f(t) } : t));
    try {
      const response = await fetch("/api/copilot", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, thread_id, message: question, lead_id: lead?.id ?? null }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "Something went wrong. Try again.");
      let failed: Extract<CopilotEvent, { type: "failed" }> | null = null;
      for await (const e of events(response)) {
        if (e.type === "answer") change(() => ({ answer: e.text, recorded: e.recorded }));
        else if (e.type === "failed") failed = e;
        else change((t) => ({ steps: t.steps.some((s) => s.id === e.step.id) ? t.steps.map((s) => (s.id === e.step.id ? e.step : s)) : [...t.steps, e.step] }));
      }
      if (failed) {
        setError(failed.text);
        setDraft(question);
        if (!failed.kept) return setLive(null);
      }
      setLive((t) => (t?.id === id ? { ...t, busy: false } : t));
      // Load the saved copy, so its buttons stay in step with the rest of the app.
      if (thread) router.refresh();
      else router.replace(`/copilot?thread=${thread_id}${lead ? `&lead=${lead.id}` : ""}`, { scroll: false });
    } catch (e) {
      setLive(null);
      setDraft(question);
      setError(e instanceof TypeError ? "We lost the connection. Reload the page to see what was saved." : messageOf(e));
    }
  };

  return (
    <div className="flex min-h-[calc(100dvh-12rem)] min-w-0 flex-col">
      <div className="grid flex-1 grid-cols-1 content-start gap-10 pb-8">
        {shown.length === 0 && (
          <div>
            <h2 className="text-3xl">{lead ? `What do you want to know about ${lead.name}?` : "What should we work on?"}</h2>
            <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {suggestions.map((s, i) => (
                <li key={s}><button type="button" disabled={busy} onClick={() => void ask(s)} className="group block h-full w-full rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2">
                  <Poster seed={3 - (i % 4)} className="h-full min-h-32 rounded-lg p-5 transition-transform duration-300 ease-(--ease) group-hover:-translate-y-1 sm:min-h-44"><span className="block max-w-[85%] text-[clamp(1.75rem,1.4rem+1.2vw,2.5rem)] leading-[0.95] font-extrabold [font-stretch:64%]">{s}</span></Poster>
                </button></li>
              ))}
            </ul>
            {suggestions.length === 0 && <p className="mt-3 max-w-prose text-muted-foreground">Without an AI key, this demo has no recorded answers about {lead?.name ?? "this"}. <Link href="/copilot" className="font-semibold text-primary underline-offset-4 hover:underline">Try the general questions</Link></p>}
          </div>
        )}
        {shown.map((t) => (
          <article key={t.id} className="grid max-w-3xl grid-cols-1 gap-4">
            <h2 className="max-w-full text-3xl break-words sm:text-4xl">{t.question}</h2>
            {t.steps.map((s) => <StepView key={s.id} step={s} />)}
            <div aria-live="polite">
              {t.answer ? <><p className="max-w-prose text-lg leading-relaxed whitespace-pre-line">{t.answer}</p>{t.recorded && <RecordedTag className="mt-2" />}</>
                : t.id === live?.id && t.steps.every((s) => s.ok !== null) ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" aria-hidden /> Thinking…</p>
                  : t.id !== live?.id && <p className="text-sm text-muted-foreground">{t.steps.length > 0 ? "There is no written answer, but the results above are saved." : "This question has no answer. Ask it again if you still need one."}</p>}
            </div>
          </article>
        ))}
        <div ref={end} className="scroll-mb-44" />
      </div>
      <form className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 -mx-2 bg-background px-2 pt-2 pb-3 md:bottom-0 md:pb-5" onSubmit={(e) => { e.preventDefault(); void ask(draft); }}>
        {error && <p role="alert" className="mb-2 text-sm text-destructive">{error}</p>}
        <div className="flex max-w-3xl items-end gap-2 rounded-xl border-2 border-key bg-card p-2 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/40">
          <textarea
            aria-label="Ask the Copilot" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1000} rows={1}
            placeholder={lead ? `Ask about ${lead.name}` : "Ask about leads, results or what to do next"}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(draft); } }}
            className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 outline-none [field-sizing:content] placeholder:text-muted-foreground"
          />
          <Button type="submit" size="icon-lg" aria-label="Send" disabled={busy || !draft.trim()}><ArrowUp /></Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">The Copilot reads your records and prepares drafts. Only you can approve or launch. The AI isn&rsquo;t given surnames, phone numbers or emails, but it does read your questions and lead notes.</p>
      </form>
    </div>
  );
}

/** Tool results are saved as JSON. Anything else is shown as it is. */
function pretty(result: string) {
  try {
    return JSON.stringify(JSON.parse(result), null, 1);
  } catch {
    return result;
  }
}

function StepView({ step: s }: { step: Step }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <details className="text-sm">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-2 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          {s.ok === null ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : s.ok ? <Check className="size-4 text-primary" aria-hidden /> : <TriangleAlert className="size-4 text-destructive" aria-hidden />}
          {s.label}{s.ok === null ? "…" : s.ok ? `, ${s.ms < 100 ? "under 0.1" : (s.ms / 1000).toFixed(1)} s` : ", didn't work"}
        </summary>
        <dl className="mt-2 grid gap-2 rounded-md bg-secondary/70 p-3 text-xs">
          <div><dt className="font-medium">Tool</dt><dd className="font-mono break-all">{s.name} {JSON.stringify(s.args)}</dd></div>
          {s.result && <div><dt className="font-medium">What the AI was told</dt><dd className="max-h-48 overflow-y-auto font-mono break-words whitespace-pre-wrap">{pretty(s.result)}</dd></div>}
        </dl>
      </details>
      {s.card && <ToolCard card={s.card} />}
    </div>
  );
}
