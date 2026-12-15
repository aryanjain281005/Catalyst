"use client";

import { ClipboardPaste, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf } from "@/lib/client-api";
import { fullDate, label, langOf, timeOf } from "@/lib/format";
import type { LeadChat } from "@/lib/services/conversations";
import { ImportChats } from "./import-chats";

type Person = { id: string; name: string };
type Line = LeadChat["messages"][number];

/** Adds text copied out of WhatsApp or Instagram to this lead's conversation. */
function PasteMessages({ lead }: { lead: Person }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <DialogTrigger render={<Button variant="outline" />}><ClipboardPaste /> Paste messages</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add messages with {lead.name}</DialogTitle>
          <DialogDescription>In WhatsApp, select several messages and copy them. Messages that are already here are skipped.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => {
          e.preventDefault();
          const values = Object.fromEntries(new FormData(e.currentTarget));
          start(async () => {
            setError("");
            try {
              const { added, stopped } = await api<{ added: number; stopped: number }>(`/api/leads/${lead.id}/conversation`, "POST", values);
              toast.success(added === 0 ? "Nothing new. All of these were here already." : `Added ${added} ${added === 1 ? "message" : "messages"}${stopped ? ". They replied, so their follow-ups stopped" : ""}`);
              setOpen(false);
              router.refresh();
            } catch (e) {
              setError(messageOf(e));
            }
          });
        }}>
          <div className="grid gap-2"><Label htmlFor="paste-text">Messages</Label><Textarea id="paste-text" name="text" rows={9} maxLength={50_000} required /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect name="channel" aria-label="Where the chat was"><option value="whatsapp">From WhatsApp</option><option value="instagram">From Instagram</option></NativeSelect>
            <Button type="submit" disabled={pending} className="ml-auto px-4">{pending ? "Adding…" : "Add messages"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The part that was searched for, marked. */
function Found({ text, query }: { text: string; query: string }) {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark className="rounded-xs bg-yellow text-key">{text.slice(i, i + query.length)}</mark><Found text={text.slice(i + query.length)} query={query} /></>;
}

function Bubble({ line, query, name }: { line: Line; query: string; name: string }) {
  if (line.direction === "system" || line.kind === "system") return <li className="mx-auto max-w-[85%] py-1 text-center text-xs text-muted-foreground"><Found text={line.body} query={query} /></li>;
  const ours = line.direction === "out";
  return (
    <li id={`message-${line.id}`} className={`w-fit max-w-[85%] scroll-my-16 target:ring-2 target:ring-magenta rounded-lg px-3 py-2 text-sm ${ours ? "ml-auto rounded-br-none bg-accent text-accent-foreground" : "rounded-bl-none bg-white"}`}>
      <span className="sr-only">{ours ? "You" : name}: </span>
      <p lang={langOf(line.body)} className={`wrap-anywhere whitespace-pre-line ${line.kind === "media" ? "text-muted-foreground italic" : ""}`}>{line.kind === "media" ? "Photo or file, not imported" : <Found text={line.body} query={query} />}</p>
      {line.time_known && <p className="mt-0.5 text-right text-xs text-muted-foreground"><time dateTime={line.sent_at}>{timeOf(line.sent_at)}</time></p>}
    </li>
  );
}

function Chat({ chat, lead }: { chat: LeadChat; lead: Person }) {
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const wanted = query.trim();
  const shown = wanted ? chat.messages.filter((m) => m.kind !== "media" && m.body.toLowerCase().includes(wanted.toLowerCase())) : chat.messages;
  // Opens on the newest message, like any chat.
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [wanted, chat.messages.length]);
  const dayOf = (m: Line) => (m.time_known ? fullDate(m.sent_at) : "Pasted, without times");
  return (
    <div>
      <div className="grid gap-3">
        <p className="text-sm text-muted-foreground">{chat.imported ? `Imported from ${label(chat.channel)}, ${fullDate(chat.imported)}` : `${chat.messages.every((m) => m.time_known) ? "From" : "Pasted from"} ${label(chat.channel)}`}</p>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label={`Search this ${label(chat.channel)} chat`} placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className="bg-white pl-8" />
        </div>
      </div>
      {wanted && <p aria-live="polite" className="mt-2 text-sm">{shown.length} {shown.length === 1 ? "message" : "messages"} found</p>}
      <div ref={box} tabIndex={0} role="region" aria-label={`${label(chat.channel)} chat with ${lead.name}`} className="relative mt-3 max-h-[34rem] overflow-y-auto overscroll-contain rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {chat.older > 0 && <p className="py-2 text-center text-xs text-muted-foreground">Showing the newest {chat.messages.length.toLocaleString("en-IN")} messages</p>}
        <ol className="grid gap-1.5 pr-1">
          {shown.map((line, i) => (
            <Fragment key={line.id}>
              {(i === 0 || dayOf(line) !== dayOf(shown[i - 1])) && <li className="mx-auto my-2 w-fit rounded-sm bg-key px-2.5 py-0.5 text-xs font-semibold text-white">{dayOf(line)}</li>}
              <Bubble line={line} query={wanted} name={lead.name} />
            </Fragment>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** The right side of a lead's page: what was said, and what happened. */
export function ChatAndTimeline({ lead, chats, children }: { lead: Person; chats: LeadChat[]; children: React.ReactNode }) {
  const count = chats.reduce((n, c) => n + c.messages.length + c.older, 0);
  return (
    <section id="chat" aria-label="Conversation and timeline" className="sheet h-fit min-w-0 scroll-mt-6 p-5 sm:p-6">
      <Tabs defaultValue={count > 0 ? "conversation" : "timeline"} className="gap-5">
        <TabsList className="w-full bg-secondary group-data-horizontal/tabs:h-10">
          <TabsTrigger value="conversation">Conversation</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>
        <TabsContent value="conversation" className="grid grid-cols-1 gap-6">
          {count === 0 && <p>No messages with {lead.name} yet. Import the chat from WhatsApp, or paste a part of it.</p>}
          {chats.map((c) => <Chat key={c.channel} chat={c} lead={lead} />)}
          <div className="flex flex-wrap gap-2"><PasteMessages lead={lead} /><ImportChats lead={lead} /></div>
        </TabsContent>
        <TabsContent value="timeline">{children}</TabsContent>
      </Tabs>
    </section>
  );
}
