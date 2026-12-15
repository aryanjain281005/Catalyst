"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AgentTeam } from "@/components/campaigns/run-view";
import { usePlayback } from "@/components/app/recorded";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf } from "@/lib/client-api";
import { LEAD_SOURCES, LEAD_STATUSES, PLATFORMS, type CampaignRun } from "@/lib/data/types";
import { label } from "@/lib/format";
import { CAMPAIGN_EXAMPLE } from "@/lib/llm/examples";

type Props = { segments: { id: string; name: string; count: number }[]; products: string[]; start?: { segment: string | null; goal: string } };

export function NewCampaign({ segments, products, start: from }: Props) {
  const router = useRouter();
  const [segment, setSegment] = useState(from?.segment ?? segments.find((s) => s.count > 0)?.id ?? "new");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [goal, setGoal] = useState(from?.goal ?? "");
  const { sample, keyless } = usePlayback();
  const example = segments.find((s) => s.name === CAMPAIGN_EXAMPLE.segment);
  return (
    <div className="grid grid-cols-1 gap-12 xl:grid-cols-[minmax(0,42rem)_minmax(0,1fr)]">
    <form className="grid h-fit gap-9" onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const text = (key: string) => form.get(key) || null;
      setError("");
      start(async () => {
        try {
          const run = await api<CampaignRun>("/api/campaign-runs", "POST", {
            segment_id: segment === "new" ? null : segment,
            new_segment: segment === "new" ? { name: form.get("segment_name"), status: text("status"), source: text("source"), interest: text("interest") } : null,
            goal: form.get("goal"), budget: form.get("budget"), days: form.get("days"), platforms: form.getAll("platform"),
          });
          router.push(`/campaigns/runs/${run.id}`);
        } catch (e) {
          setError(messageOf(e));
        }
      });
    }}>
      <fieldset>
        <legend className="mb-3 text-[1.625rem] font-bold [font-stretch:70%]">Who is it for?</legend>
        <div className="grid gap-2">
          {[...segments, { id: "new", name: "A new group", count: null }].map((s) => (
            <label key={s.id} className="flex cursor-pointer items-center gap-3 sheet px-4 py-3.5 transition-colors has-checked:bg-key has-checked:text-white not-has-checked:hover:bg-accent has-disabled:opacity-50 has-focus-visible:ring-2 has-focus-visible:ring-ring">
              <input type="radio" name="segment" value={s.id} checked={segment === s.id} disabled={s.count === 0} onChange={() => setSegment(s.id)} className="size-4 accent-yellow" />
              <span className="flex-1 font-semibold">{s.name}</span>
              {s.count !== null && <span className="text-sm tabular-nums opacity-80">{s.count} {s.count === 1 ? "lead" : "leads"}</span>}
            </label>
          ))}
        </div>
        {segment === "new" && (
          <div className="mt-3 grid gap-4 rounded-lg bg-tint p-4 sm:grid-cols-2">
            <div className="grid gap-2 sm:col-span-2"><Label htmlFor="segment_name">Group name</Label><Input id="segment_name" name="segment_name" required maxLength={80} className="bg-card" /></div>
            <div className="grid gap-2"><Label htmlFor="status">Stage</Label><NativeSelect id="status" name="status"><option value="">Any</option>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</NativeSelect></div>
            <div className="grid gap-2"><Label htmlFor="source">Source</Label><NativeSelect id="source" name="source"><option value="">Any</option>{LEAD_SOURCES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</NativeSelect></div>
            <div className="grid gap-2 sm:col-span-2"><Label htmlFor="interest">Interested in</Label><NativeSelect id="interest" name="interest"><option value="">Any product</option>{products.map((p) => <option key={p}>{p}</option>)}</NativeSelect></div>
          </div>
        )}
      </fieldset>
      <div className="grid gap-2"><Label htmlFor="goal" className="text-[1.625rem] font-bold [font-stretch:70%]">What should it achieve?</Label><Textarea id="goal" name="goal" value={goal} onChange={(e) => setGoal(e.target.value)} rows={2} required minLength={5} maxLength={300} placeholder="Win bulk poster orders from campus clubs before the January fests" className="bg-card" />
        {sample && example && <p className="text-sm text-muted-foreground">{keyless ? "Recorded example" : "For example"}: <button type="button" onClick={() => { setSegment(example.id); setGoal(CAMPAIGN_EXAMPLE.goal); }} className="text-left font-semibold text-primary underline-offset-4 hover:underline">{CAMPAIGN_EXAMPLE.goal}</button></p>}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2"><Label htmlFor="budget">Budget in ₹</Label><Input id="budget" name="budget" type="number" min={0} step={100} defaultValue={5000} required className="bg-card" /></div>
        <div className="grid gap-2"><Label htmlFor="days">Length in days</Label><Input id="days" name="days" type="number" min={3} max={60} defaultValue={14} required className="bg-card" /></div>
      </div>
      <fieldset>
        <legend className="mb-3 text-sm font-medium">Platforms</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {PLATFORMS.map((p) => <label key={p} className="flex items-center gap-2 text-sm"><input type="checkbox" name="platform" value={p} defaultChecked={p === "instagram" || p === "linkedin"} className="size-4 accent-primary" />{label(p)}</label>)}
        </div>
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" disabled={pending} className="justify-self-start">{pending ? "Starting…" : "Build campaign"}</Button>
    </form>
    <AgentTeam />
    </div>
  );
}
