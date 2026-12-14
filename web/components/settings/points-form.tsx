"use client";

import { useState } from "react";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import type { RuleInput } from "@/lib/services/settings";

const NAMES: Record<string, string> = {
  quote_requested: "Asked for a quote", reply_received: "Replied", link_clicked: "Clicked a link", site_visit: "Visited your website", message_opened: "Opened a message",
};
type Draft = { event_type: string; active: boolean; points: string; half_life_days: string; daily_cap: string };
const draftOf = (r: RuleInput): Draft => ({ event_type: r.event_type, active: r.active, points: String(r.points), half_life_days: String(r.half_life_days), daily_cap: r.daily_cap === null ? "" : String(r.daily_cap) });
const number = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));

export function PointsForm({ rules }: { rules: RuleInput[] }) {
  const [drafts, setDrafts] = useState(() => rules.map(draftOf));
  const [pending, run] = useAction();
  const set = (event_type: string, patch: Partial<Draft>) => setDrafts((all) => all.map((d) => (d.event_type === event_type ? { ...d, ...patch } : d)));
  const changed = JSON.stringify(drafts) !== JSON.stringify(rules.map(draftOf));
  return (
    <form className="mt-6" noValidate onSubmit={(e) => {
      e.preventDefault();
      run(async () => {
        const { moved } = await api<{ moved: number }>("/api/scoring-rules", "PUT", {
          rules: drafts.map((d) => ({ event_type: d.event_type, active: d.active, points: number(d.points), half_life_days: number(d.half_life_days), daily_cap: d.daily_cap.trim() === "" ? null : number(d.daily_cap) })),
        });
        return moved === 0 ? "Points saved. No lead changed between hot, warm and cold." : `Points saved. ${moved} open ${moved === 1 ? "lead" : "leads"} changed between hot, warm and cold.`;
      });
    }}>
      <ul className="divide-y border-y">
        {drafts.map((d) => {
          const name = NAMES[d.event_type] ?? d.event_type;
          const points = number(d.points), days = number(d.half_life_days);
          return (
            <li key={d.event_type} className="grid grid-cols-3 items-end md:items-center gap-x-4 gap-y-3 py-5 md:grid-cols-[minmax(0,1fr)_6rem_8rem_8rem]">
              <div className="col-span-3 md:col-span-1">
                <label className="flex w-fit items-center gap-3 font-semibold"><input type="checkbox" checked={d.active} onChange={(e) => set(d.event_type, { active: e.target.checked })} className="size-4.5 accent-primary" />{name}</label>
                <p className="mt-1 pl-7.5 text-sm text-muted-foreground">
                  {!d.active ? "Earns nothing." : points > 0 && days > 0 ? `${points} points today, ${(points / 2).toLocaleString("en-IN")} after ${days} ${days === 1 ? "day" : "days"}.` : "Fill in the points and days."}
                </p>
              </div>
              <Field label="Points" name={name} value={d.points} disabled={!d.active} onChange={(points) => set(d.event_type, { points })} />
              <Field label="Halves after" unit="days" name={name} value={d.half_life_days} disabled={!d.active} onChange={(half_life_days) => set(d.event_type, { half_life_days })} />
              <Field label="Most per day" placeholder="No limit" name={name} value={d.daily_cap} disabled={!d.active} onChange={(daily_cap) => set(d.event_type, { daily_cap })} />
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending || !changed}>{pending ? "Saving…" : "Save points"}</Button>
        {changed && <Button type="button" variant="ghost" disabled={pending} onClick={() => setDrafts(rules.map(draftOf))}>Undo changes</Button>}
      </div>
    </form>
  );
}

type FieldProps = { label: string; unit?: string; name: string; value: string; placeholder?: string; disabled: boolean; onChange: (value: string) => void };
function Field({ label, unit, name, value, placeholder, disabled, onChange }: FieldProps) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}{unit && <span className="font-normal text-muted-foreground"> ({unit})</span>}<span className="sr-only">: {name}</span></span>
      <Input inputMode="numeric" value={value} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="tabular-nums" />
    </label>
  );
}
