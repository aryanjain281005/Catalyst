"use client";

import { Check, MessageCircleQuestion, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { AnswerOnce } from "@/components/app/answer-once";
import { copyText } from "@/components/app/copy-buttons";
import { RecordedTag } from "@/components/app/recorded";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { api, messageOf } from "@/lib/client-api";
import { ANSWER_TOPICS, LOST_REASONS, type Fact } from "@/lib/data/types";
import { fullDate, label, langOf } from "@/lib/format";
import type { leadSuggestions, Suggestion } from "@/lib/services/extraction";

/** What pressing Accept will change, so nobody is surprised. */
const EFFECT: Record<Fact["type"], string> = {
  requirement: "Fills in what they want, and the order value when we know the price",
  price_quoted: "Sets the order value and moves the lead to Proposal",
  order_confirmed: "Moves the lead to Won",
  lost_signal: "Moves the lead to Lost and keeps the reason",
  advance_paid: "Adds a note", delivered: "Adds a note", occasion: "Adds a note, and with a day, saves it to the lead's dates for a reminder", complaint: "Adds a note", owner_answer: "Saves it as your answer, so AI can tell other customers the same", open_question: "",
};

function Field({ text, children }: { text: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return <div className="grid gap-1.5"><Label htmlFor={id}>{text}</Label>{children(id)}</div>;
}

/** The fields an owner can correct before accepting. */
function Fields({ fact, products }: { fact: Fact; products: string[] }) {
  switch (fact.type) {
    case "requirement": return (
      <>
        <Field text="What they want">{(id) => <Input id={id} name="wants" defaultValue={fact.wants} maxLength={160} required />}</Field>
        <Field text="Product">{(id) => <NativeSelect id={id} name="product" defaultValue={fact.product ?? ""} className="w-full"><option value="">Not on the list</option>{products.map((p) => <option key={p}>{p}</option>)}</NativeSelect>}</Field>
        <Field text="How many">{(id) => <Input id={id} name="quantity" type="number" min={0} max={100000} defaultValue={fact.quantity ?? ""} />}</Field>
        <Field text="Size">{(id) => <Input id={id} name="size" defaultValue={fact.size ?? ""} maxLength={40} />}</Field>
        <Field text="Needed by">{(id) => <Input id={id} name="needed_by" type="date" defaultValue={fact.needed_by ?? ""} />}</Field>
      </>
    );
    case "price_quoted": return (
      <>
        <Field text="Amount in rupees">{(id) => <Input id={id} name="amount" type="number" min={1} step="any" defaultValue={fact.amount} required />}</Field>
        <Field text="What it was for">{(id) => <Input id={id} name="for_what" defaultValue={fact.for_what} maxLength={160} />}</Field>
      </>
    );
    case "advance_paid": return <Field text="Amount in rupees">{(id) => <Input id={id} name="amount" type="number" min={1} step="any" defaultValue={fact.amount ?? ""} required />}</Field>;
    case "occasion": return (
      <>
        <Field text="Occasion">{(id) => <Input id={id} name="what" defaultValue={fact.what} maxLength={160} required />}</Field>
        <Field text="Date">{(id) => <Input id={id} name="date" type="date" defaultValue={fact.date ?? ""} />}</Field>
      </>
    );
    case "lost_signal": return <Field text="Reason">{(id) => <NativeSelect id={id} name="reason" defaultValue={fact.reason} className="w-full">{LOST_REASONS.map((r) => <option key={r} value={r}>{label(r)}</option>)}</NativeSelect>}</Field>;
    case "complaint": return <Field text="What is wrong">{(id) => <Input id={id} name="about" defaultValue={fact.about} maxLength={160} required />}</Field>;
    case "owner_answer": return (
      <>
        <Field text="Topic">{(id) => <NativeSelect id={id} name="topic" defaultValue={fact.topic} className="w-full">{ANSWER_TOPICS.map((t) => <option key={t} value={t}>{label(t)}</option>)}</NativeSelect>}</Field>
        <Field text="Question">{(id) => <Input id={id} name="question" defaultValue={fact.question} maxLength={200} required />}</Field>
        <Field text="Your answer">{(id) => <Input id={id} name="answer" defaultValue={fact.answer} maxLength={300} required />}</Field>
      </>
    );
    default: return null;
  }
}
const EDITABLE = new Set<Fact["type"]>(["requirement", "price_quoted", "advance_paid", "occasion", "lost_signal", "complaint", "owner_answer"]);

/** The words it comes from. Jumps to the message when that is still there. */
function Evidence({ item }: { item: Suggestion }) {
  // The marks are text, because the ones a <q> draws don't take clicks.
  const words = <span lang={langOf(item.quote)} className="wrap-anywhere">&ldquo;{item.quote}&rdquo;</span>;
  const day = <span className="text-muted-foreground"> on {fullDate(item.said_at)}</span>;
  if (!item.message_id) return <p className="mt-1 text-sm">{words}{day}</p>;
  return <p className="mt-1 text-sm"><a href={`#message-${item.message_id}`} className="underline decoration-magenta decoration-2 underline-offset-4 hover:bg-yellow">{words}</a>{day}</p>;
}

function Row({ item, products, open }: { item: Suggestion; products: string[]; open: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const send = (body: object, done: string) => start(async () => {
    try {
      await api(`/api/extractions/${item.id}`, "PATCH", body);
      toast.success(done);
    } catch (error) {
      toast.error(messageOf(error));
    }
    router.refresh();
  });
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <p className="text-lg font-semibold wrap-anywhere">{item.text}</p>
      <Evidence item={item} />
      {editing ? (
        <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          send({ action: "accept", fact: { type: item.type, ...Object.fromEntries(new FormData(e.currentTarget)) } }, "Saved with your changes");
        }}>
          <Fields fact={item.fact} products={products} />
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={pending} className="px-4">{pending ? "Saving…" : "Accept with changes"}</Button>
            <Button variant="ghost" disabled={pending} onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => send({ action: "accept" }, "Accepted")} aria-label={`Accept: ${item.text}`}><Check /> Accept</Button>
            {EDITABLE.has(item.type) && <Button variant="outline" disabled={pending} onClick={() => setEditing(true)} aria-label={`Edit: ${item.text}`}><Pencil /> Edit</Button>}
            <Button variant="ghost" disabled={pending} onClick={() => send({ action: "reject" }, "Rejected. Nothing changed")} aria-label={`Reject: ${item.text}`}><X /> Reject</Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{open || item.type === "owner_answer" ? EFFECT[item.type] : "Adds a note. This lead is closed, so its stage stays the same"}.</p>
        </>
      )}
    </li>
  );
}

type Props = Awaited<ReturnType<typeof leadSuggestions>> & { leadId: string; products: string[]; open: boolean };

/** What AI found in this lead's chat. Nothing on the lead changes until the owner accepts it. */
export function FromChat({ leadId, products, open, proposed, questions, unread, ready }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (proposed.length === 0 && questions.length === 0 && unread === 0) return null;
  const read = () => start(async () => {
    try {
      const { found } = await api<{ found: number }>(`/api/leads/${leadId}/read`, "POST");
      toast.success(found === 0 ? "Read it. There was nothing new to note." : `Found ${found} ${found === 1 ? "thing" : "things"} in the chat`);
    } catch (error) {
      toast.error(messageOf(error));
    }
    router.refresh();
  });
  return (
    <section aria-labelledby="from-chat" className="sheet p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="from-chat">From the chat</h2>
        {proposed.some((p) => p.recorded) && <RecordedTag />}
      </div>
      {unread > 0 && (ready ? (
        <div className="mt-3">
          <p className="max-w-prose">There are messages nobody has read yet. AI can list what they want, what was promised and what is still unanswered. You decide what to keep.</p>
          <Button className="mt-4 px-4" disabled={pending} onClick={read}>{pending ? "Reading…" : "Read the chat"}</Button>
        </div>
      ) : (
        <p className="mt-3 max-w-prose">Without an AI key, this demo can only read the chats it has recorded answers for. This isn&rsquo;t one of them.</p>
      ))}
      {questions.length > 0 && (
        <ul className="mt-5 grid gap-3">
          {questions.map((q) => (
            <li key={q.id} className="flex gap-3 rounded-md bg-yellow p-3 text-key">
              <MessageCircleQuestion className="mt-0.5 size-5 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1"><p className="font-semibold wrap-anywhere">{q.text}</p><p className="mt-1 text-sm"><span lang={langOf(q.quote)} className="wrap-anywhere">&ldquo;{q.quote}&rdquo;</span> on {fullDate(q.said_at)}</p>
                {q.answer ? (
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-sm"><p className="min-w-0 flex-1 basis-48"><span className="font-semibold">You tell customers:</span> {q.answer}</p><Button variant="outline" className="bg-white text-key" onClick={async () => { if (await copyText(q.answer!)) toast.success("Copied. Paste it into your reply"); }}>Copy answer</Button></div>
                ) : q.fact.type === "open_question" && <div className="mt-3"><AnswerOnce question={q.fact.question} after="Saved. You can copy it into your reply" /></div>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {proposed.length > 0 && <ul className="mt-5 divide-y">{proposed.map((p) => <Row key={p.id} item={p} products={products} open={open} />)}</ul>}
    </section>
  );
}
