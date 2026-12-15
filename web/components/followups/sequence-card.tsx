"use client";

import { BriefcaseBusiness, Camera, Mail, MessageCircle, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AnswerOnce } from "@/components/app/answer-once";
import { copyText } from "@/components/app/copy-buttons";
import { RecordedTag, usePlayback } from "@/components/app/recorded";
import { useAction } from "@/components/app/use-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import type { FollowupMessage } from "@/lib/data/types";
import { ago, label, langOf, when } from "@/lib/format";
import { instagramLink, mailtoLink, whatsappLink } from "@/lib/outreach";
import type { Channel, SequenceView } from "@/lib/services/followups";
import { isSent, isWaiting } from "@/lib/status";
import { fromIndiaInput, toIndiaInput } from "@/lib/time";

const ICONS: Record<Channel, LucideIcon> = { whatsapp: MessageCircle, email: Mail, instagram: Camera, linkedin: BriefcaseBusiness };

const HOW = { whatsapp_link: "Sent on WhatsApp", mailto: "Sent from your email app", copied: "Copied and sent by you", resend: "Emailed" };

const STATUS: Record<FollowupMessage["status"], { text: (m: FollowupMessage) => string; className: string }> = {
  draft: { text: (m) => (m.scheduled_at ? `Draft for ${when(m.scheduled_at)}` : "Draft"), className: "bg-yellow text-key" },
  approved: { text: () => "Approved, needs a time", className: "bg-yellow text-key" },
  scheduled: { text: (m) => (m.scheduled_at ? `Scheduled for ${when(m.scheduled_at)}` : "Scheduled"), className: "bg-accent text-accent-foreground" },
  due: { text: (m) => `Send now, due ${m.scheduled_at ? ago(m.scheduled_at) : ""}`, className: "bg-yellow text-key" },
  sending: { text: () => "Sending", className: "bg-accent text-accent-foreground" },
  sent: { text: (m) => `${m.channel_action ? HOW[m.channel_action] : "Sent"} ${m.scheduled_at ? ago(m.scheduled_at) : ""}`, className: "bg-secondary" },
  failed: { text: () => "Not sent", className: "bg-destructive text-white" },
  sent_mock: { text: (m) => `Sent in demo ${m.scheduled_at ? ago(m.scheduled_at) : ""}`, className: "bg-secondary" },
  replied: { text: () => "They replied", className: "bg-magenta text-white" },
  cancelled: { text: () => "Cancelled", className: "bg-muted text-muted-foreground" },
};

const change = (id: string, body: object) => api(`/api/followups/${id}`, "PATCH", body);

export function SequenceCard({ sequence, showLead = true }: { sequence: SequenceView; showLead?: boolean }) {
  const [pending, run] = useAction();
  const act = (action: "approve" | "stop", done: string) => run(async () => {
    await api(`/api/sequences/${sequence.id}`, "PATCH", { action });
    return done;
  });
  return (
    <article className="sheet">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-1 sm:px-6">
        <div className="min-w-0">
          {showLead && <h3 className="text-2xl"><Link href={`/leads/${sequence.lead.id}`} className="underline-offset-4 hover:underline">{sequence.lead.name}</Link></h3>}
          <p className="text-sm text-muted-foreground">{sequence.goal}{showLead && sequence.lead.interest && `, about ${sequence.lead.interest}`}</p>
          {sequence.messages.some((m) => m.recorded) && <RecordedTag className="mt-1.5" />}
        </div>
        {sequence.status === "draft" && (
          <div className="flex gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => act("stop", "Drafts discarded")}>Discard</Button>
            <Button disabled={pending} onClick={() => act("approve", "Approved and scheduled")}>Approve and schedule</Button>
          </div>
        )}
        {sequence.status === "active" && <Button variant="outline" disabled={pending} onClick={() => act("stop", "Follow-ups stopped")}>Stop follow-ups</Button>}
      </header>
      {sequence.status === "draft" && sequence.open_questions.length > 0 && (
        <div className="mx-5 mt-4 rounded-lg bg-yellow px-4 py-3 text-key sm:mx-6">
          <p className="font-semibold">Answer once</p>
          <p className="mt-1 text-sm">The AI left this out because it didn&rsquo;t know. Save your answer, and every later draft can use it.</p>
          <ul className="mt-3 grid gap-4">{sequence.open_questions.map((q) => <li key={q}><AnswerOnce question={q} after={`Saved. Draft again to use it for ${sequence.lead.name}.`} /></li>)}</ul>
        </div>
      )}
      <ol className="px-5 py-5 sm:px-6">
        {sequence.messages.map((m, i) => <Message key={m.id} message={m} lead={sequence.lead} last={i === sequence.messages.length - 1} />)}
      </ol>
    </article>
  );
}

function Message({ message: m, lead, last }: { message: FollowupMessage; lead: SequenceView["lead"]; last: boolean }) {
  const [mode, setMode] = useState<"view" | "edit" | "reply">("view");
  const [pending, run] = useAction();
  const Icon = ICONS[m.channel];
  const status = STATUS[m.status];
  const waiting = isWaiting(m);
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!last && <span className="absolute top-9 bottom-0 left-4 w-0.5 -translate-x-1/2 bg-input" aria-hidden />}
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-key text-white"><Icon className="size-4" aria-hidden /></span>
      <div className={`min-w-0 flex-1 ${m.status === "cancelled" ? "opacity-60" : ""}`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-sm">
          <span className="font-medium">{label(m.channel)}</span>
          <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${status.className}`}>{status.text(m)}</span>
          {m.test_id && m.version && <Link href="/followups/tests" className="rounded-sm bg-secondary px-2 py-0.5 text-xs font-medium underline-offset-2 hover:underline">Version {m.version.toUpperCase()} of a test</Link>}
        </div>
        {mode === "edit" ? (
          <EditForm message={m} onDone={() => setMode("view")} />
        ) : (
          <div lang={langOf(m.body)} className="mt-2 max-w-prose rounded-lg rounded-tl-none bg-card px-4 py-3">
            {m.subject && <p className="mb-2 font-semibold">{m.subject}</p>}
            <p className="break-words whitespace-pre-line">{m.body}</p>
          </div>
        )}
        {mode === "reply" && <ReplyForm message={m} onDone={() => setMode("view")} />}
        {m.error && <p className="mt-2 max-w-prose text-sm text-destructive">{m.error}</p>}
        {mode === "view" && waiting && m.status !== "draft" && <SendButtons message={m} lead={lead} pending={pending} run={run} />}
        {mode === "view" && waiting && (
          <div className="mt-2 -ml-2 flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={() => setMode("edit")}>Edit</Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(async () => { await change(m.id, { action: "cancel" }); return "Message cancelled"; })}>Cancel message</Button>
          </div>
        )}
        {mode === "view" && isSent(m) && (
          <Button variant="ghost" size="sm" className="mt-2 -ml-2" onClick={() => setMode("reply")}>Log a reply</Button>
        )}
      </div>
    </li>
  );
}

/** Ways to send an approved message. The owner's own click opens WhatsApp or their email app, and we note it on the timeline. */
function SendButtons({ message: m, lead, pending, run }: { message: FollowupMessage; lead: SequenceView["lead"]; pending: boolean; run: (work: () => Promise<string>) => void }) {
  const { email } = usePlayback();
  const send = (via: string, done: string) => run(async () => { await change(m.id, { action: "send", via }); return done; });
  // Sample numbers are invented, so WhatsApp asks who to send it to instead.
  const whatsapp = m.channel === "whatsapp" ? whatsappLink(lead.is_demo ? null : lead.phone ?? "", m.body) : null;
  const mailto = m.channel === "email" && lead.email ? mailtoLink(lead.email, m.subject ?? "", m.body) : null;
  const demo = lead.is_demo ? " (demo)" : "";
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" onClick={() => send("whatsapp_link", "WhatsApp is open. Press send there. It's on the timeline.")} className={buttonVariants({ size: "sm" })}>Send on WhatsApp{demo}</a>}
        {email && mailto && <Button size="sm" disabled={pending} onClick={() => run(async () => {
          const { status, error } = await api<FollowupMessage>(`/api/followups/${m.id}`, "PATCH", { action: "send", via: "resend" });
          if (status !== "sent") throw new Error(error ?? "This lead can't be emailed.");
          return "Email sent";
        })}>Send email now</Button>}
        {mailto && <a href={mailto} onClick={() => send("mailto", "Your email app is open. Press send there. It's on the timeline.")} className={buttonVariants({ size: "sm", variant: email ? "outline" : "default" })}>Open in email{demo}</a>}
        {m.channel === "instagram" && lead.instagram && <a href={instagramLink(lead.instagram)} target="_blank" rel="noreferrer" onClick={async () => { if (await copyText(m.body)) send("copied", "Copied, and Instagram is open. Paste it there and press send."); }} className={buttonVariants({ size: "sm" })}>Copy and open Instagram</a>}
        <Button variant="outline" size="sm" disabled={pending} onClick={async () => { if (await copyText(m.body)) send("copied", "Copied and marked as sent"); }}>Copy and mark as sent</Button>
        {lead.is_demo && <Button variant="outline" size="sm" disabled={pending} onClick={() => send("demo", "Sent in demo. Nothing left the app.")}>Pretend to send</Button>}
      </div>
      {whatsapp && lead.is_demo && <p className="mt-2 text-xs text-muted-foreground">Sample numbers are invented, so WhatsApp asks you who to send it to.</p>}
      {m.channel === "whatsapp" && !whatsapp && <p className="mt-2 text-xs text-muted-foreground">{lead.phone ? `"${lead.phone}" isn't a full phone number, so WhatsApp can't open it.` : "This lead has no phone number."}</p>}
    </div>
  );
}

function EditForm({ message: m, onDone }: { message: FollowupMessage; onDone: () => void }) {
  const [pending, run] = useAction();
  return (
    <form className="mt-2 grid max-w-prose gap-2" onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      run(async () => {
        await change(m.id, {
          action: "edit", subject: m.channel === "email" ? form.get("subject") : null, body: form.get("body"),
          scheduled_at: fromIndiaInput(String(form.get("time"))),
        });
        onDone();
        return "Message saved";
      });
    }}>
      {m.channel === "email" && <Input name="subject" aria-label="Subject" defaultValue={m.subject ?? ""} maxLength={200} required />}
      <Textarea name="body" aria-label="Message" defaultValue={m.body} rows={5} maxLength={3000} required />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm">Send at <Input type="datetime-local" name="time" required defaultValue={m.scheduled_at ? toIndiaInput(m.scheduled_at) : ""} className="w-auto" /></label>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onDone}>Back</Button>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save message"}</Button>
        </div>
      </div>
    </form>
  );
}

function ReplyForm({ message: m, onDone }: { message: FollowupMessage; onDone: () => void }) {
  const [pending, run] = useAction();
  return (
    <form className="mt-3 grid max-w-prose gap-2" onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const opted_out = form.has("opted_out");
      run(async () => {
        await change(m.id, { action: "reply", body: form.get("body"), opted_out });
        onDone();
        return opted_out ? "Saved. They won't be contacted again." : "Reply logged. Remaining messages are cancelled.";
      });
    }}>
      <Textarea name="body" aria-label="What they said" placeholder="What did they say?" rows={2} maxLength={2000} autoFocus />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="opted_out" className="size-4 accent-primary" /> They asked us to stop</label>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onDone}>Back</Button>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Log reply"}</Button>
        </div>
      </div>
    </form>
  );
}
