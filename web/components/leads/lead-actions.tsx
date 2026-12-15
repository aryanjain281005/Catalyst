"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { LEAD_STATUSES, LOST_REASONS, type LeadStatus, type LostReason } from "@/lib/data/types";
import { label, lostReason } from "@/lib/format";

export function StageSelect({ id, status }: { id: string; status: LeadStatus }) {
  const [pending, run] = useAction();
  return (
    <label className="flex items-center gap-2 text-sm font-medium">
      Stage
      <NativeSelect value={status} disabled={pending} onChange={(e) => run(async () => {
        await api(`/api/leads/${id}`, "PATCH", { status: e.target.value });
        return `Moved to ${label(e.target.value)}`;
      })}>
        {LEAD_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
      </NativeSelect>
    </label>
  );
}

/** Why a lost lead was lost, from a fixed list, so the reasons can be counted. */
export function LostReasonSelect({ id, reason }: { id: string; reason: LostReason | null }) {
  const [pending, run] = useAction();
  return (
    <label className="flex items-center gap-2 text-sm font-medium">
      Why it was lost
      <NativeSelect value={reason ?? ""} disabled={pending} onChange={(e) => run(async () => {
        await api(`/api/leads/${id}`, "PATCH", { lost_reason: e.target.value || null });
        return e.target.value ? `Saved: ${lostReason(e.target.value as LostReason)}` : "Reason cleared";
      })}>
        <option value="">Not recorded</option>
        {LOST_REASONS.map((r) => <option key={r} value={r}>{lostReason(r)}</option>)}
      </NativeSelect>
    </label>
  );
}

export function ExplainButton({ id, again }: { id: string; again: boolean }) {
  const [pending, run] = useAction();
  return (
    <Button variant={again ? "outline" : "default"} disabled={pending} onClick={() => run(async () => {
      await api(`/api/leads/${id}/explain`, "POST");
      return "Explanation ready";
    })}>
      <Sparkles /> {pending ? "Reading the facts…" : again ? "Explain again" : "Explain this score"}
    </Button>
  );
}

export function ScoreButton() {
  const [pending, run] = useAction();
  return (
    <Button disabled={pending} onClick={() => run(async () => {
      const { scored } = await api<{ scored: number }>("/api/leads/score", "POST");
      return `Scored ${scored} ${scored === 1 ? "lead" : "leads"}`;
    })}>
      {pending ? "Scoring…" : "Score now"}
    </Button>
  );
}

export function NoteForm({ id }: { id: string }) {
  const [pending, run] = useAction();
  const [body, setBody] = useState("");
  return (
    <form className="grid gap-2" onSubmit={(e) => {
      e.preventDefault();
      run(async () => {
        await api(`/api/leads/${id}/activities`, "POST", { body });
        setBody("");
        return "Note added";
      });
    }}>
      <Textarea aria-label="New note" placeholder="Add a note about this lead" rows={2} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
      <Button type="submit" variant="outline" className="justify-self-end" disabled={pending || !body.trim()}>{pending ? "Adding…" : "Add note"}</Button>
    </form>
  );
}
