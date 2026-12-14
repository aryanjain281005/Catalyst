"use client";

import { MessageSquareText, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { RecordedTag, usePlayback } from "@/components/app/recorded";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, messageOf } from "@/lib/client-api";
import { BUYER_TYPES, LANGUAGES, LEAD_SOURCES, type Campaign, type Lead } from "@/lib/data/types";
import { label } from "@/lib/format";
import { CHAT_EXAMPLES } from "@/lib/llm/examples";
import type { ChatDraft } from "@/lib/services/chat-intake";

export type CampaignChoice = Pick<Campaign, "id" | "name">;

/** The fields a lead has, for adding one and for editing one. */
function LeadFields({ lead, campaigns, full = false }: { lead?: Partial<Lead>; campaigns: CampaignChoice[]; full?: boolean }) {
  const field = (name: keyof Lead & string, text: string, props: React.ComponentProps<"input"> = {}) => (
    <div className="grid gap-2"><Label htmlFor={`lead-${name}`}>{text}</Label><Input id={`lead-${name}`} name={name} defaultValue={String(lead?.[name] ?? "")} className="h-9" {...props} /></div>
  );
  const choice = (name: keyof Lead & string, text: string, value: string, options: React.ReactNode) => (
    <div className="grid gap-2"><Label htmlFor={`lead-${name}`}>{text}</Label><NativeSelect id={`lead-${name}`} name={name} defaultValue={value} className="w-full">{options}</NativeSelect></div>
  );
  return (
    <>
      {field("name", "Name", { required: true, maxLength: 160 })}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("email", "Email", { type: "email" })}
        {field("phone", "Phone", { type: "tel" })}
        {field("instagram", "Instagram name", { placeholder: "@username", maxLength: 80 })}
        {field("interest", "Interested in", { maxLength: 200 })}
        {field("est_value", "Order value in ₹", { type: "number", min: 0, step: "any" })}
        {choice("source", "Source", lead?.source ?? "website", LEAD_SOURCES.filter((s) => s !== "import" || lead?.source === "import").map((s) => <option key={s} value={s}>{label(s)}</option>))}
        {choice("buyer_type", "Who is buying", lead?.buyer_type ?? "", <><option value="">Not sure</option>{BUYER_TYPES.map((b) => <option key={b} value={b}>{label(b)}</option>)}</>)}
        {choice("language", "Write to them in", lead?.language ?? "", <><option value="">Same as my business</option>{LANGUAGES.map((l) => <option key={l} value={l}>{label(l)}</option>)}</>)}
      </div>
      {campaigns.length > 0 && choice("campaign_id", "Campaign", lead?.campaign_id ?? "", <><option value="">None</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</>)}
      {full && (
        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-2 text-sm text-muted-foreground">From your website statistics. Leave empty if you don&rsquo;t know.</legend>
          {field("visits", "Visits", { type: "number", min: 0, step: 1 })}
          {field("time_on_site", "Seconds on site", { type: "number", min: 0, step: "any" })}
          {field("pages_per_visit", "Pages per visit", { type: "number", min: 0, step: "any" })}
        </fieldset>
      )}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="do_not_email" defaultChecked={lead?.do_not_email} className="size-4 accent-primary" /> Doesn&rsquo;t want email</label>
    </>
  );
}

const read = (form: HTMLFormElement) => {
  const data = new FormData(form);
  return { ...Object.fromEntries(data), do_not_email: data.has("do_not_email") };
};

/** Saves a new lead. When someone with the same contact is already there, offers to open them instead. */
function NewLead({ campaigns, draft, chat, onSaved }: { campaigns: CampaignChoice[]; draft?: ChatDraft; chat?: { text: string; channel: string }; onSaved: () => void }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [same, setSame] = useState<{ id: string; name: string } | null>(null);
  const [pending, start] = useTransition();
  const reset = () => { setError(""); setSame(null); };
  const add = (form: HTMLFormElement, anyway = false) => start(async () => {
    reset();
    try {
      const { lead, scored, chat_lost } = await api<{ lead: Lead; scored: boolean; chat_lost?: boolean }>("/api/leads", "POST", { ...read(form), anyway, origin: draft ? "chat" : "form", ...(chat && { chat: { ...chat, customer: draft?.name ?? "" } }) });
      toast.success(scored ? `${lead.name} added and scored` : `${lead.name} added. Scoring is unavailable, so score them later.`);
      if (chat_lost) toast.warning("The chat itself wasn't saved. Paste it again on this page, under Conversation.");
      onSaved();
      router.push(`/leads/${lead.id}`);
    } catch (e) {
      setError(messageOf(e));
      if (e instanceof ApiError && e.data.duplicate) setSame(e.data.duplicate as { id: string; name: string });
    }
  });
  return (
    <form className="grid gap-4" onChange={() => same && reset()} onSubmit={(e) => { e.preventDefault(); add(e.currentTarget); }}>
      <LeadFields campaigns={campaigns} lead={draft} />
      {draft && <div className="grid gap-2"><Label htmlFor="lead-note">Note for the timeline</Label><Textarea id="lead-note" name="note" rows={3} maxLength={2000} defaultValue={draft.note} /></div>}
      {error && <p role="alert" className={same ? "text-sm" : "text-sm text-destructive"}>{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {same ? (
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={(e) => add(e.currentTarget.form!, true)}>Add anyway</Button>
            <Link href={`/leads/${same.id}`} className={buttonVariants()}>Open {same.name}</Link>
          </>
        ) : <Button type="submit" disabled={pending} className="px-4">{pending ? "Adding…" : "Add lead"}</Button>}
      </div>
    </form>
  );
}

export function AddLead({ campaigns }: { campaigns: CampaignChoice[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}><Plus /> Add lead</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a lead</DialogTitle>
          <DialogDescription>Add an email, a phone number or an Instagram name so you can reach them.</DialogDescription>
        </DialogHeader>
        <NewLead campaigns={campaigns} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Turns a pasted conversation into a filled-in form. Nothing is saved until the owner has checked it. */
export function PasteChat({ campaigns }: { campaigns: CampaignChoice[] }) {
  const { sample, keyless } = usePlayback();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [channel, setChannel] = useState<keyof typeof CHAT_EXAMPLES>("whatsapp");
  const [draft, setDraft] = useState<ChatDraft | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const close = (next: boolean) => { setOpen(next); setDraft(null); setError(""); if (!next) setText(""); };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogTrigger render={<Button variant="outline" />}><MessageSquareText /> Paste a chat</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{draft ? "Check what we found" : "Turn a chat into a lead"}</DialogTitle>
          <DialogDescription>{draft ? "Correct anything that's wrong, then add the lead. The chat is saved with them." : "Paste a WhatsApp or Instagram conversation. Phone numbers, email addresses and @usernames are taken out before the AI reads it."}</DialogDescription>
        </DialogHeader>
        {draft ? (
          <>
            {draft.recorded && <p className="text-sm"><RecordedTag /></p>}
            <NewLead campaigns={campaigns} draft={draft} chat={{ text, channel }} onSaved={() => close(false)} />
          </>
        ) : (
          <form className="grid gap-4" onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              setError("");
              try {
                setDraft(await api<ChatDraft>("/api/leads/from-chat", "POST", { text, channel }));
              } catch (e) {
                setError(messageOf(e));
              }
            });
          }}>
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="chat-text">Conversation</Label>
                {sample && <Button type="button" variant="link" size="sm" className="px-0" onClick={() => setText(CHAT_EXAMPLES[channel])}>Use an example chat</Button>}
              </div>
              <Textarea id="chat-text" rows={9} maxLength={8000} required value={text} onChange={(e) => setText(e.target.value)} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <NativeSelect aria-label="Where the chat was" value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}><option value="whatsapp">From WhatsApp</option><option value="instagram">From Instagram</option></NativeSelect>
              <Button type="submit" disabled={pending || !text.trim()} className="ml-auto px-4">{pending ? "Reading…" : "Read the chat"}</Button>
            </div>
            {keyless && <p className="text-xs text-muted-foreground">Without an AI key, this demo can only read the example chats.</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function EditLead({ lead, campaigns }: { lead: Lead; campaigns: CampaignChoice[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = (work: () => Promise<void>) => start(async () => {
    setError("");
    try {
      await work();
    } catch (e) {
      setError(messageOf(e));
    }
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setDeleting(false); setError(""); }}>
      <DialogTrigger render={<Button variant="outline" />}><Pencil /> Edit</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{deleting ? `Delete ${lead.name}?` : `Edit ${lead.name}`}</DialogTitle>
          <DialogDescription>{deleting ? "Their scores, timeline and follow-ups are deleted too. This can't be undone." : "A change to the source or the website numbers gives a new Fit score."}</DialogDescription>
        </DialogHeader>
        {deleting ? (
          <div className="flex flex-wrap justify-end gap-2">
            {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
            <Button variant="outline" disabled={pending} onClick={() => setDeleting(false)}>Keep lead</Button>
            <Button variant="destructive" disabled={pending} onClick={() => run(async () => {
              await api(`/api/leads/${lead.id}`, "DELETE");
              toast.success(`${lead.name} deleted`);
              router.replace("/leads");
            })}>{pending ? "Deleting…" : "Delete lead"}</Button>
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={(e) => {
            e.preventDefault();
            const values = read(e.currentTarget);
            run(async () => {
              await api(`/api/leads/${lead.id}`, "PATCH", values);
              toast.success("Changes saved");
              setOpen(false);
              router.refresh();
            });
          }}>
            <LeadFields lead={lead} campaigns={campaigns} full />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap justify-between gap-2">
              <Button type="button" variant="destructive" disabled={pending} onClick={() => setDeleting(true)}>Delete lead</Button>
              <Button type="submit" disabled={pending} className="px-4">{pending ? "Saving…" : "Save changes"}</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
