"use client";

import { useState } from "react";
import { DeleteButton } from "@/components/app/delete-button";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/client-api";
import { CUSTOMER_GROUPS, LEAD_SOURCES, LEAD_STATUSES, type CustomerGroup, type LeadSource, type LeadStatus, type Segment } from "@/lib/data/types";
import { label } from "@/lib/format";

type Mix = { status: LeadStatus; source: LeadSource; interest: string; group: CustomerGroup | null; count: number }[];
/** Same names as lib/services/after-sale GROUPS, which is server code. */
const GROUP_NAME: Record<CustomerGroup, string> = { champions: "Champions", loyal: "Loyal", promising: "Promising", at_risk: "At risk", one_time: "One-time", lost: "Lost" };
type Shared = { mix: Mix; products: string[] };
const list = new Intl.ListFormat("en-IN", { type: "disjunction" });

/** The rule in words. */
const shortDay = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function describe({ status, source, interest, group, bought, reachable }: Segment["filter"]) {
  const parts = [
    bought ? `who ordered between ${shortDay(bought.from)} and ${shortDay(bought.to)}` : null,
    reachable ? "who agreed to offers and reminders" : null,
    group?.length ? `customers who are ${list.format(group.map((g) => GROUP_NAME[g]))}` : null,
    status?.length ? `in the ${list.format(status.map(label))} stage` : null,
    source?.length ? `from ${list.format(source.map(label))}` : null,
    interest ? `asking about ${interest}` : null,
  ].filter(Boolean);
  return parts.length ? `Leads ${parts.join(", ")}` : "Every lead";
}

export function Groups({ segments, ...shared }: { segments: (Segment & { count: number })[] } & Shared) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <>
      <ul className="mt-6 divide-y border-y">
        {segments.map((s) => (
          <li key={s.id} className="py-5">
            {editing === s.id ? <GroupForm segment={s} {...shared} onDone={() => setEditing(null)} /> : (
              <div className="flex items-center justify-between gap-6">
                <div className="min-w-0"><h3>{s.name}</h3><p className="mt-0.5 text-sm text-muted-foreground">{describe(s.filter)}</p></div>
                <div className="flex shrink-0 items-center gap-4"><span className="font-semibold tabular-nums">{s.count} {s.count === 1 ? "lead" : "leads"}</span><Button variant="outline" size="sm" onClick={() => setEditing(s.id)} aria-label={`Edit ${s.name}`}>Edit</Button></div>
              </div>
            )}
          </li>
        ))}
        {segments.length === 0 && <li className="py-5 text-muted-foreground">No groups yet. Make one for the people you want to reach next.</li>}
        {editing === "new" && <li className="py-5"><GroupForm {...shared} onDone={() => setEditing(null)} /></li>}
      </ul>
      {editing !== "new" && <Button className="mt-5" variant="outline" onClick={() => setEditing("new")}>New group</Button>}
    </>
  );
}

function GroupForm({ segment, mix, products, onDone }: { segment?: Segment; onDone: () => void } & Shared) {
  const [name, setName] = useState(segment?.name ?? "");
  const [status, setStatus] = useState<LeadStatus[]>(segment?.filter.status ?? []);
  const [source, setSource] = useState<LeadSource[]>(segment?.filter.source ?? []);
  const [interest, setInterest] = useState(segment?.filter.interest ?? "");
  const [group, setGroup] = useState<CustomerGroup[]>(segment?.filter.group ?? []);
  const [pending, run] = useAction();
  const id = segment?.id ?? "new";
  const count = mix.filter((m) => (!status.length || status.includes(m.status)) && (!source.length || source.includes(m.source)) && (!interest || m.interest === interest) && (!group.length || (m.group !== null && group.includes(m.group)))).reduce((n, m) => n + m.count, 0);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api(segment ? `/api/segments/${segment.id}` : "/api/segments", segment ? "PATCH" : "POST", { name, filter: { status, source, interest: interest || null, group } });
      onDone();
      return "Group saved";
    });
  };
  return (
    <form onSubmit={save} className="grid gap-5">
      <div className="grid max-w-md gap-2"><Label htmlFor={`${id}-name`}>Group name</Label><Input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus /></div>
      <Choices legend="Stage" all={LEAD_STATUSES} chosen={status} onChange={setStatus} />
      <Choices legend="Source" all={LEAD_SOURCES} chosen={source} onChange={setSource} />
      <Choices legend="Customer group, from their orders" all={CUSTOMER_GROUPS} chosen={group} onChange={setGroup} name={(g) => GROUP_NAME[g]} />
      <div className="grid max-w-md gap-2"><Label htmlFor={`${id}-interest`}>Interested in</Label>
        <NativeSelect id={`${id}-interest`} value={interest} onChange={(e) => setInterest(e.target.value)}><option value="">Any product</option>{[...new Set([...products, ...(interest ? [interest] : [])])].map((p) => <option key={p}>{p}</option>)}</NativeSelect>
      </div>
      <p aria-live="polite" className="text-sm"><span className="font-semibold tabular-nums">{count} {count === 1 ? "lead" : "leads"}</span> right now. <span className="text-muted-foreground">Leave a question unticked to include everyone.</span></p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save group"}</Button><Button type="button" variant="ghost" onClick={onDone}>Back</Button></div>
        {segment && <DeleteButton label="Delete group" variant="ghost" question="Delete this group? Its leads and campaigns stay." pending={pending} onDelete={() => run(async () => { await api(`/api/segments/${segment.id}`, "DELETE"); onDone(); return "Group deleted"; })} />}
      </div>
    </form>
  );
}

function Choices<T extends string>({ legend, all, chosen, onChange, name = label }: { legend: string; all: readonly T[]; chosen: T[]; onChange: (chosen: T[]) => void; name?: (v: T) => string }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {all.map((v) => (
          <label key={v} className="flex min-h-10 cursor-pointer items-center rounded-lg border border-input bg-card px-3 text-sm font-medium transition-colors has-checked:border-key has-checked:bg-key has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-ring">
            <input type="checkbox" className="sr-only" checked={chosen.includes(v)} onChange={(e) => onChange(e.target.checked ? all.filter((x) => x === v || chosen.includes(x)) : chosen.filter((x) => x !== v))} />{name(v)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
