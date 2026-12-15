"use client";

import { Pencil, Plus } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { ANSWER_TOPICS, type BusinessFact } from "@/lib/data/types";
import { ago, label } from "@/lib/format";
import type { answerBook } from "@/lib/services/business-facts";
import { AnswerOnce } from "./answer-once";
import { useAction } from "./use-action";

function AnswerForm({ fact, close }: { fact?: BusinessFact; close: () => void }) {
  const id = useId();
  const [pending, run] = useAction();
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.currentTarget));
      if (!values.topic) delete values.topic;
      run(async () => {
        await api(fact ? `/api/business-facts/${fact.id}` : "/api/business-facts", fact ? "PATCH" : "POST", values);
        close();
        return "Answer saved";
      });
    }}>
      <div className="grid gap-1.5"><Label htmlFor={`${id}q`}>Question</Label><Input id={`${id}q`} name="question" defaultValue={fact?.question} placeholder="How long does delivery take?" maxLength={200} required /></div>
      <div className="grid gap-1.5"><Label htmlFor={`${id}t`}>Topic</Label><NativeSelect id={`${id}t`} name="topic" defaultValue={fact?.topic ?? ""} className="w-full">{!fact && <option value="">Work it out from the question</option>}{ANSWER_TOPICS.map((t) => <option key={t} value={t}>{label(t)}</option>)}</NativeSelect></div>
      <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor={`${id}a`}>Your answer</Label><Textarea id={`${id}a`} name="answer" defaultValue={fact?.answer} rows={2} maxLength={300} required /></div>
      <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={pending} className="px-4">{pending ? "Saving…" : "Save answer"}</Button><Button variant="ghost" disabled={pending} onClick={close}>Cancel</Button></div>
    </form>
  );
}

function Saved({ fact }: { fact: BusinessFact }) {
  const [editing, setEditing] = useState(false);
  const [pending, run] = useAction();
  if (editing) return <li className="py-5"><AnswerForm fact={fact} close={() => setEditing(false)} /></li>;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-4">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm text-muted-foreground">{fact.question}</p>
        <p className="mt-0.5 font-semibold wrap-anywhere">{fact.answer}</p>
        <p className="mt-1 text-xs text-muted-foreground">{label(fact.topic)}{fact.source === "chat" && ", from a chat"}</p>
      </div>
      <div className="flex gap-1">
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)} aria-label={`Edit: ${fact.question}`}><Pencil /> Edit</Button>
        <Button variant="ghost" size="sm" disabled={pending} aria-label={`Stop using: ${fact.question}`} onClick={() => run(async () => {
          await api(`/api/business-facts/${fact.id}`, "PATCH", { status: "retired" });
          return "AI won't use this answer any more";
        })}>Stop using</Button>
      </div>
    </li>
  );
}

/** Everything the owner has told customers, and what customers still ask that has no answer. */
export function SavedAnswers({ active, retired, unanswered }: Awaited<ReturnType<typeof answerBook>>) {
  const [adding, setAdding] = useState(false);
  const [pending, run] = useAction();
  return (
    <section aria-labelledby="answers" className="mt-16">
      <h2 id="answers" className="text-3xl">What you tell customers</h2>
      <p className="mt-2 max-w-prose text-muted-foreground">AI may repeat these answers, with their numbers and conditions. Any other delivery time, payment term or policy is refused.</p>
      {active.length > 0 && <ul className="mt-4 divide-y border-y">{active.map((f) => <Saved key={f.id} fact={f} />)}</ul>}
      <div className="mt-5">{adding ? <AnswerForm close={() => setAdding(false)} /> : <Button variant="outline" onClick={() => setAdding(true)}><Plus /> Add an answer</Button>}</div>
      {unanswered.length > 0 && (
        <div className="sheet mt-8 p-5 sm:p-6">
          <h3 className="text-2xl">Still unanswered</h3>
          <p className="mt-1 text-sm text-muted-foreground">Leads asked these, and nothing above answers them.</p>
          <ul className="mt-5 grid gap-6">
            {unanswered.slice(0, 8).map((u) => (
              <li key={u.question}><AnswerOnce question={u.question} /><p className="mt-1.5 text-xs text-muted-foreground">Asked by {u.people} {u.people === 1 ? "lead" : "leads"}, last {ago(u.last)}</p></li>
            ))}
          </ul>
        </div>
      )}
      {retired.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-semibold">Answers you stopped using ({retired.length})</summary>
          <ul className="mt-2 divide-y">
            {retired.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <p className="min-w-0 flex-1 basis-64"><span className="text-muted-foreground">{f.question}</span> {f.answer}</p>
                <Button variant="outline" size="sm" disabled={pending} aria-label={`Use again: ${f.question}`} onClick={() => run(async () => {
                  await api(`/api/business-facts/${f.id}`, "PATCH", { status: "active" });
                  return "AI can use this answer again";
                })}>Use again</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
