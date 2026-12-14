"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { api, messageOf } from "@/lib/client-api";
import type { Lead, LeadStatus } from "@/lib/data/types";
import { label } from "@/lib/format";

const GOAL_FOR: Record<LeadStatus, string> = {
  new: "Say hello and find out what they need",
  contacted: "Get a reply",
  qualified: "Move them to a quote",
  proposal: "Get a decision on the quote",
  won: "Thank them and ask for a review",
  lost: "Win them back",
};

type Props = {
  lead: Pick<Lead, "id" | "name" | "status" | "email" | "phone" | "instagram" | "do_not_email">;
  again?: boolean;
  variant?: "default" | "outline";
};

export function DraftButton({ lead, again = false, variant = "default" }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const channels = [
    { id: "whatsapp", ready: Boolean(lead.phone), why: "no phone number", on: true },
    { id: "email", ready: Boolean(lead.email) && !lead.do_not_email, why: lead.do_not_email ? "opted out" : "no address", on: true },
    { id: "instagram", ready: Boolean(lead.instagram), why: "no username", on: !lead.phone },
    { id: "linkedin", ready: true, why: "", on: false },
  ];
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <DialogTrigger render={<Button variant={variant} />}><Sparkles /> {again ? "Draft again" : "Draft follow-ups"}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Draft follow-ups for {lead.name}</DialogTitle>
          <DialogDescription>AI writes them in your brand voice, using this lead&rsquo;s history. Nothing is scheduled until you approve it.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-5" onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setError("");
          start(async () => {
            try {
              await api("/api/followups/generate", "POST", {
                lead_id: lead.id, goal: form.get("goal"), channels: form.getAll("channel"), count: Number(form.get("count")),
              });
              setOpen(false);
              toast.success(`Drafts ready for ${lead.name}`);
              router.refresh();
            } catch (e) {
              setError(messageOf(e));
            }
          });
        }}>
          <div className="grid gap-2">
            <Label htmlFor="draft-goal">Goal</Label>
            <NativeSelect id="draft-goal" name="goal" defaultValue={GOAL_FOR[lead.status]}>
              {Object.values(GOAL_FOR).map((g) => <option key={g}>{g}</option>)}
            </NativeSelect>
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Channels</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {channels.map((c) => (
                <label key={c.id} className={`flex items-center gap-2 text-sm ${c.ready ? "" : "text-muted-foreground"}`}>
                  <input type="checkbox" name="channel" value={c.id} defaultChecked={c.ready && c.on} disabled={!c.ready} className="size-4 accent-primary" />
                  {label(c.id)}{!c.ready && ` (${c.why})`}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-2">
            <Label htmlFor="draft-count">Number of messages</Label>
            <NativeSelect id="draft-count" name="count" defaultValue="3" className="w-24">
              {[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}
            </NativeSelect>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending} className="justify-self-end">{pending ? "Writing…" : "Write drafts"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
