"use client";

import { FileText, MessagesSquare, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { usePlayback } from "@/components/app/recorded";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { api, messageOf } from "@/lib/client-api";
import type { ChatImport } from "@/lib/data/types";
import { ago, fullDate } from "@/lib/format";
import { SAMPLE_EXPORTS } from "@/lib/llm/examples";
import type { FilePreview, FileResult } from "@/lib/services/conversations";

type Reply = { files: FilePreview[]; results: FileResult[]; scored: boolean };
type Choices = { owner: string; orders: Record<string, "dmy" | "mdy"> };
const NONE: Choices = { owner: "", orders: {} };
/** Hosting refuses larger requests, so many files travel in several. */
const BATCH = 4_000_000;
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : more}`;

async function send(files: File[], action: "preview" | "import", choices: Choices, lead?: string): Promise<Reply> {
  const batches: File[][] = [[]];
  for (const file of files) {
    const last = batches.at(-1)!;
    if (last.length && last.reduce((n, f) => n + f.size, 0) + file.size > BATCH) batches.push([file]);
    else last.push(file);
  }
  const total: Reply = { files: [], results: [], scored: true };
  for (const batch of batches) {
    const form = new FormData();
    for (const file of batch) form.append("files", file);
    form.set("options", JSON.stringify({ action, ...choices, lead_id: lead ?? null }));
    const reply = await api<Reply>("/api/chat-imports", "POST", form);
    total.files.push(...reply.files);
    total.results.push(...reply.results);
    total.scored &&= reply.scored;
  }
  return total;
}

/** Brings WhatsApp's own "Export chat" files in. With a lead, the chat goes to them. */
export function ImportChats({ lead, variant = "outline" }: { lead?: { id: string; name: string }; variant?: "outline" | "default" }) {
  const router = useRouter();
  const { sample } = usePlayback();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [choices, setChoices] = useState(NONE);
  const [found, setFound] = useState<FilePreview[] | null>(null);
  const [done, setDone] = useState<Reply | null>(null);
  const [earlier, setEarlier] = useState<ChatImport[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const reset = () => { setFiles([]); setChoices(NONE); setFound(null); setDone(null); setError(""); setRemoving(null); };
  const run = (work: () => Promise<void>) => start(async () => {
    setError("");
    try {
      await work();
    } catch (e) {
      setError(messageOf(e));
    }
  });
  const loadEarlier = async () => {
    const response = await fetch("/api/chat-imports").catch(() => null);
    if (response?.ok) setEarlier(await response.json());
  };
  const look = (next: File[], chosen: Choices) => {
    if (next.length === 0) return;
    setFiles(next);
    setChoices(chosen);
    run(async () => setFound((await send(next, "preview", chosen, lead?.id)).files));
  };
  const choose = (list: FileList | null) => look([...(list ?? [])], NONE);
  const samples = () => run(async () => {
    const loaded = await Promise.all(SAMPLE_EXPORTS.map(async (name) => {
      const response = await fetch(`/samples/${encodeURIComponent(name)}`);
      if (!response.ok) throw new Error("The sample chats didn't load. Try again.");
      return new File([await response.blob()], name, { type: "text/plain" });
    }));
    setFiles(loaded);
    setChoices(NONE);
    setFound((await send(loaded, "preview", NONE)).files);
  });
  const confirm = () => run(async () => {
    const reply = await send(files, "import", choices, lead?.id);
    setDone(reply);
    const added = reply.results.reduce((n, r) => n + (r.ok ? r.added : 0), 0);
    if (added) toast.success(`Added ${many(added, "message")}`);
    router.refresh();
    void loadEarlier();
  });
  const remove = (id: string) => run(async () => {
    const gone = await api<{ messages: number; leads: number }>(`/api/chat-imports/${id}`, "DELETE");
    setEarlier((list) => list.filter((f) => f.id !== id));
    setRemoving(null);
    toast.success(`Removed ${many(gone.messages, "message")}${gone.leads ? ` and ${many(gone.leads, "lead")}` : ""}`);
    router.refresh();
  });

  const ready = found?.filter((f) => f.ok) ?? [];
  const problems = found?.filter((f) => !f.ok) ?? [];
  const names = [...new Set(problems.flatMap((p) => p.names ?? []))];

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); reset(); if (next && !lead) void loadEarlier(); }}>
      <DialogTrigger render={<Button variant={variant} />}>{lead ? <Upload /> : <MessagesSquare />} {lead ? "Import export file" : "Import chats"}</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{lead ? `Import your chat with ${lead.name}` : "Import WhatsApp chats"}</DialogTitle>
          <DialogDescription>In WhatsApp, open a chat, choose Export chat, then Without media. Phone numbers, emails and UPI IDs in the messages never reach the AI.</DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="grid grid-cols-1 gap-4 text-sm" role="status">
            <ul className="divide-y">
              {done.results.map((r) => (
                <li key={r.file} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  {r.ok ? (
                    <>
                      <Link href={`/leads/${r.lead.id}`} onClick={() => setOpen(false)} className="font-semibold text-primary underline-offset-4 hover:underline">{r.lead.name}</Link>
                      <span>{r.added === 0 ? "Nothing new, all of it was here already" : `${many(r.added, "new message")}${r.new_lead ? ", added as a lead" : ""}`}{r.stopped > 0 && ". They replied, so their follow-ups stopped"}</span>
                    </>
                  ) : <span className="text-destructive">{r.file}: {r.message}</span>}
                </li>
              ))}
              {done.files.map((f) => !f.ok && <li key={f.file} className="py-2.5 wrap-anywhere">{f.file}: not imported. {f.message}</li>)}
            </ul>
            {!done.scored && <p>Scoring is unavailable right now. Use &ldquo;Score now&rdquo; on the leads page later.</p>}
            <Button className="justify-self-end px-4" onClick={() => setOpen(false)}>Done</Button>
          </div>
        ) : found ? (
          <div className="grid grid-cols-1 gap-4 text-sm">
            {names.length > 0 && (
              <label className="sheet grid gap-2 p-4 font-semibold">
                Which of these names is you?
                <NativeSelect value={choices.owner} disabled={pending} onChange={(e) => look(files, { ...choices, owner: e.target.value })} className="w-full font-normal sm:w-72">
                  <option value="">Choose your name</option>
                  {names.map((n) => <option key={n} value={n}>{n}</option>)}
                </NativeSelect>
              </label>
            )}
            {ready.length > 0 && (
              <ul aria-label="Chats found" className="divide-y border-y">
                {ready.map((f) => (
                  <li key={f.file} className="grid gap-x-4 gap-y-0.5 py-3 sm:grid-cols-[1fr_auto]">
                    <p className="font-semibold wrap-anywhere">{f.title}</p>
                    <p className={f.lead ? "sm:text-right" : "font-semibold text-magenta-ink sm:text-right"}>{f.lead ? `Goes to ${f.lead.name}` : "New lead"}</p>
                    <p className="text-muted-foreground">{many(f.messages, "message")}{f.media > 0 && `, ${many(f.media, "photo or file", "photos and files")} not included`}</p>
                    <p className="text-muted-foreground sm:text-right">{fullDate(f.from) === fullDate(f.to) ? fullDate(f.from) : `${fullDate(f.from)} to ${fullDate(f.to)}`}</p>
                    {f.notes.map((n) => <p key={n} className="sm:col-span-2">{n}</p>)}
                  </li>
                ))}
              </ul>
            )}
            {problems.filter((p) => !p.names).map((p) => (
              <div key={p.file} className="rounded-lg border border-destructive/40 p-3">
                <p className="font-semibold wrap-anywhere">{p.file}</p>
                <p className="mt-1 wrap-anywhere">{p.message}</p>
                {p.dates && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(["dmy", "mdy"] as const).map((order) => <Button key={order} size="sm" variant="outline" disabled={pending} onClick={() => look(files, { ...choices, orders: { ...choices.orders, [p.file]: order } })}>{p.dates![order]}</Button>)}
                  </div>
                )}
              </div>
            ))}
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" disabled={pending} onClick={reset}>Choose other files</Button>
              {ready.length > 0 && <Button disabled={pending} onClick={confirm} className="px-4">{pending ? "Working…" : `Import ${many(ready.length, "chat")}`}</Button>}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files); }}
              className={`grid cursor-pointer justify-items-center gap-2 rounded-lg border-2 border-dashed px-4 py-9 text-center transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 ${over ? "border-primary bg-accent" : "border-input hover:bg-tint"}`}>
              <input type="file" accept=".txt,.zip,text/plain,application/zip" multiple={!lead} className="sr-only" disabled={pending} onChange={(e) => choose(e.target.files)} />
              <MessagesSquare className="size-7 text-primary" aria-hidden />
              <span className="font-semibold">{pending ? "Reading the chats…" : lead ? "Choose the export file, or drop it here" : "Choose export files, or drop them here"}</span>
              <span className="text-sm text-muted-foreground">.txt or .zip, up to 10 MB. You see what was found before anything is saved.</span>
            </label>
            {sample && !lead && <p className="text-sm">No export at hand? <Button variant="link" className="h-auto p-0" disabled={pending} onClick={samples}>Try three sample chats</Button></p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {earlier.length > 0 && (
              <section aria-labelledby="earlier-imports">
                <h3 id="earlier-imports" className="text-base">Earlier imports</h3>
                <ul className="mt-2 max-h-56 divide-y overflow-y-auto text-sm">
                  {earlier.map((f) => (
                    <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1 wrap-anywhere">{f.file_name}<span className="block text-muted-foreground">{many(f.messages, "message")}, {ago(f.created_at)}</span></span>
                      {removing === f.id ? (
                        <span className="flex gap-2">
                          <Button size="sm" variant="outline" disabled={pending} onClick={() => setRemoving(null)}>Keep</Button>
                          <Button size="sm" variant="destructive" disabled={pending} onClick={() => remove(f.id)}>Remove its messages</Button>
                        </span>
                      ) : <Button size="icon" variant="ghost" aria-label={`Remove ${f.file_name}`} disabled={pending} onClick={() => setRemoving(f.id)}><Trash2 /></Button>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
