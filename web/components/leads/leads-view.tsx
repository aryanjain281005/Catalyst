"use client";

import { Columns3, Rows3, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, messageOf } from "@/lib/client-api";
import { LEAD_SOURCES, LEAD_STATUSES, type LeadStatus } from "@/lib/data/types";
import { label } from "@/lib/format";
import type { ScoredLead } from "@/lib/services/leads";
import { AddLead, PasteChat, type CampaignChoice } from "./lead-form";
import { Board } from "./board";
import { ImportLeads } from "./import-leads";
import { LeadsTable } from "./leads-table";

export type Filters = { view: "table" | "board"; q: string; status: string; source: string; band: string };
const EMPTY = { q: "", status: "open", source: "", band: "" };

export function LeadsView({ leads: initial, campaigns, filters: start }: { leads: ScoredLead[]; campaigns: CampaignChoice[]; filters: Filters }) {
  const router = useRouter();
  const [filters, setFilters] = useState(start);
  const [moved, setMoved] = useState<Record<string, LeadStatus>>({});
  const [scoring, startScoring] = useTransition();

  // Keep the address in step, so a filtered view can be reloaded or shared.
  const set = (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    const params = new URLSearchParams(Object.entries(next).filter(([k, v]) => v && v !== (k === "view" ? "table" : k === "status" ? "open" : "")));
    window.history.replaceState(null, "", params.size ? `?${params}` : window.location.pathname);
  };

  const leads = useMemo(() => initial.map((l) => (moved[l.id] ? { ...l, status: moved[l.id] } : l)), [initial, moved]);
  const query = useDeferredValue(filters.q.trim().toLowerCase());
  const shown = useMemo(() => leads.filter((l) =>
    (!query || [l.name, l.email, l.phone, l.interest].some((v) => v?.toLowerCase().includes(query)))
    && (!filters.source || l.source === filters.source)
    && (!filters.band || l.band === filters.band)
    && (filters.view === "board" || filters.status === "all" || (filters.status === "open" ? l.status !== "won" && l.status !== "lost" : l.status === filters.status)),
  ), [leads, query, filters]);
  const unscored = leads.filter((l) => l.priority === null).length;

  const move = async (lead: ScoredLead, status: LeadStatus) => {
    const before = lead.status;
    if (before === status) return;
    setMoved((m) => ({ ...m, [lead.id]: status }));
    try {
      await api(`/api/leads/${lead.id}`, "PATCH", { status });
      toast.success(`${lead.name} moved to ${label(status)}`, { action: { label: "Undo", onClick: () => void move({ ...lead, status }, before) } });
    } catch (error) {
      setMoved((m) => ({ ...m, [lead.id]: before }));
      toast.error(messageOf(error));
    }
  };

  const scoreAll = () => startScoring(async () => {
    try {
      const { scored } = await api<{ scored: number }>("/api/leads/score", "POST");
      toast.success(`Scored ${scored} ${scored === 1 ? "lead" : "leads"}`);
      router.refresh();
    } catch (error) {
      toast.error(messageOf(error));
    }
  });

  if (leads.length === 0) {
    return (
      <div className="max-w-lg py-12">
        <h1>No leads yet</h1>
        <p className="mt-3 mb-6 text-muted-foreground">Import a spreadsheet of people who have asked about your products, or add one by hand. Each gets a score as soon as it&rsquo;s saved.</p>
        <div className="flex flex-wrap gap-2"><ImportLeads /><PasteChat campaigns={campaigns} /><AddLead campaigns={campaigns} /></div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>{leads.filter((l) => l.band === "hot" && l.status !== "won" && l.status !== "lost").length} hot leads, {leads.length} in all</h1>
          <p className="mt-2 text-muted-foreground" aria-live="polite">
            Showing {shown.length === leads.length ? "everyone" : shown.length}, highest priority first
          </p>
        </div>
        <div className="flex flex-wrap gap-2"><ImportLeads /><PasteChat campaigns={campaigns} /><AddLead campaigns={campaigns} /></div>
      </header>

      {unscored > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">
          <p>{unscored} {unscored === 1 ? "lead has" : "leads have"} no score yet.</p>
          <Button size="sm" onClick={scoreAll} disabled={scoring}>{scoring ? "Scoring…" : "Score now"}</Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:min-w-56 sm:flex-1 xl:max-w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label="Search leads" placeholder="Name, contact or product" value={filters.q} onChange={(e) => set({ q: e.target.value })} className="pl-9" />
        </div>
        {filters.view === "table" && (
          <NativeSelect className="min-w-0 basis-[calc(50%-0.25rem)] grow sm:grow-0 sm:basis-auto" aria-label="Stage" value={filters.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="open">Open leads</option>
            <option value="all">All stages</option>
            {LEAD_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </NativeSelect>
        )}
        <NativeSelect className="min-w-0 basis-[calc(50%-0.25rem)] grow sm:grow-0 sm:basis-auto" aria-label="Source" value={filters.source} onChange={(e) => set({ source: e.target.value })}>
          <option value="">All sources</option>
          {LEAD_SOURCES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </NativeSelect>
        <NativeSelect className="min-w-0 basis-[calc(50%-0.25rem)] grow sm:grow-0 sm:basis-auto" aria-label="Priority" value={filters.band} onChange={(e) => set({ band: e.target.value })}>
          <option value="">Any priority</option>
          <option value="hot">Hot</option>
          <option value="warm">Warm</option>
          <option value="cold">Cold</option>
        </NativeSelect>
        <div role="group" aria-label="View" className="flex rounded-lg bg-secondary p-1 max-sm:basis-[calc(50%-0.25rem)] max-sm:grow max-sm:*:flex-1 max-sm:*:justify-center sm:ml-auto">
          {([["table", "Table", Rows3], ["board", "Board", Columns3]] as const).map(([view, name, Icon]) => (
            <button key={view} type="button" aria-pressed={filters.view === view} onClick={() => set({ view })}
              className="flex h-8 items-center gap-1.5 rounded-md px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring font-medium transition-colors aria-pressed:bg-key aria-pressed:text-white">
              <Icon className="size-4" aria-hidden />{name}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="sheet p-10 text-center">
          <p className="text-lg font-semibold">No leads match these filters</p>
          <Button variant="outline" className="mt-4" onClick={() => set(EMPTY)}>Clear filters</Button>
        </div>
      ) : filters.view === "table" ? (
        <LeadsTable key={JSON.stringify(filters)} leads={shown} />
      ) : (
        <Board leads={shown} onMove={move} />
      )}
    </div>
  );
}
