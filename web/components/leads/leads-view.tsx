"use client";

import { Columns3, Rows3, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { DownloadCsv } from "@/components/app/download-csv";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, messageOf } from "@/lib/client-api";
import { LEAD_SOURCES, LEAD_STATUSES, type LeadStatus } from "@/lib/data/types";
import { label } from "@/lib/format";
import type { LeadFilters, LeadPage } from "@/lib/services/lead-list";
import type { ScoredLead } from "@/lib/services/leads";
import { AddLead, PasteChat, type CampaignChoice } from "./lead-form";
import { Board } from "./board";
import { ImportChats } from "./import-chats";
import { ImportLeads } from "./import-leads";
import { LeadsTable } from "./leads-table";

const EMPTY = { q: "", status: "open", source: "", band: "" } as const;
const DEFAULTS = { view: "table", ...EMPTY, page: 1, show: 25 };

/** Only what differs from the default, to keep addresses short. */
const toParams = (filters: LeadFilters) =>
  new URLSearchParams(Object.entries(filters).filter(([k, v]) => v !== DEFAULTS[k as keyof typeof DEFAULTS]).map(([k, v]) => [k, String(v)]));

export function LeadsView({ data, campaigns, filters: current }: { data: LeadPage; campaigns: CampaignChoice[]; filters: LeadFilters }) {
  const router = useRouter();
  // What the person chose, which is ahead of the page until the server answers.
  const [filters, setFilters] = useState(current);
  const [moved, setMoved] = useState<Record<string, { from: LeadStatus; to: LeadStatus }>>({});
  const [loading, startLoading] = useTransition();
  const [scoring, startScoring] = useTransition();
  const [typing, setTyping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // A link to this page, such as Leads in the menu, changes the address without going through here.
  const address = JSON.stringify(current);
  const [seen, setSeen] = useState(address);
  if (seen !== address) {
    setSeen(address);
    if (!typing) setFilters(current);
  }

  // The address holds the filters, so a filtered view can be reloaded or shared. Any new filter starts at page 1.
  const set = (patch: Partial<LeadFilters>) => {
    const next = { ...filters, page: 1, show: DEFAULTS.show, ...patch };
    setFilters(next);
    const params = toParams(next);
    clearTimeout(timer.current);
    const go = () => { setTyping(false); startLoading(() => router.replace(params.size ? `/leads?${params}` : "/leads", { scroll: false })); };
    if (patch.q) { setTyping(true); timer.current = setTimeout(go, 250); } else go();
  };

  // A card moves the moment it is dropped. Once the server sends it from its new column, the move no longer applies.
  const placeOf = (l: ScoredLead) => (moved[l.id]?.from === l.status ? moved[l.id].to : l.status);
  const columns = data.columns.map((c) => {
    const arrived = data.columns.flatMap((x) => (x.status === c.status ? [] : x.leads.filter((l) => placeOf(l) === c.status)));
    const left = c.leads.filter((l) => placeOf(l) !== c.status);
    const value = (rows: ScoredLead[]) => rows.reduce((sum, l) => sum + l.est_value, 0);
    return {
      ...c, count: c.count + arrived.length - left.length, value: c.value + value(arrived) - value(left),
      leads: [...c.leads.filter((l) => !left.includes(l)), ...arrived.map((l) => ({ ...l, status: c.status }))].sort((a, b) => (b.priority ?? -1) - (a.priority ?? -1)),
    };
  });
  const { unscored } = data;

  const move = async (lead: ScoredLead, status: LeadStatus) => {
    const before = lead.status;
    if (before === status) return;
    setMoved((m) => ({ ...m, [lead.id]: { from: before, to: status } }));
    try {
      await api(`/api/leads/${lead.id}`, "PATCH", { status });
      router.refresh();
      toast.success(`${lead.name} moved to ${label(status)}`, { action: { label: "Undo", onClick: () => void move({ ...lead, status }, before) } });
    } catch (error) {
      setMoved((m) => Object.fromEntries(Object.entries(m).filter(([id]) => id !== lead.id)));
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

  if (data.total === 0) {
    return (
      <div className="max-w-lg py-12">
        <h1>No leads yet</h1>
        <p className="mt-3 mb-6 text-muted-foreground">Import your WhatsApp chats or a spreadsheet of people who asked about your products, or add one by hand. Each gets a score as soon as it&rsquo;s saved.</p>
        <div className="flex flex-wrap gap-2"><ImportChats /><ImportLeads /><PasteChat campaigns={campaigns} /><AddLead campaigns={campaigns} /></div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>{data.hot} hot leads, {data.total} in all</h1>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
            <p aria-live="polite">Showing {data.found === data.total ? "everyone" : data.found}, highest priority first</p>
            {data.found > 0 && <DownloadCsv href={`/api/export/leads?${toParams(current)}`}>Download {data.found === data.total ? "all" : `these ${data.found}`} as CSV</DownloadCsv>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2"><ImportChats /><ImportLeads /><PasteChat campaigns={campaigns} /><AddLead campaigns={campaigns} /></div>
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
          <NativeSelect className="min-w-0 basis-[calc(50%-0.25rem)] grow sm:grow-0 sm:basis-auto" aria-label="Stage" value={filters.status} onChange={(e) => set({ status: e.target.value as LeadFilters["status"] })}>
            <option value="open">Open leads</option>
            <option value="all">All stages</option>
            {LEAD_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </NativeSelect>
        )}
        <NativeSelect className="min-w-0 basis-[calc(50%-0.25rem)] grow sm:grow-0 sm:basis-auto" aria-label="Source" value={filters.source} onChange={(e) => set({ source: e.target.value as LeadFilters["source"] })}>
          <option value="">All sources</option>
          {LEAD_SOURCES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </NativeSelect>
        <NativeSelect className="min-w-0 basis-[calc(50%-0.25rem)] grow sm:grow-0 sm:basis-auto" aria-label="Priority" value={filters.band} onChange={(e) => set({ band: e.target.value as LeadFilters["band"] })}>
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

      <div aria-busy={loading} className={`transition-opacity duration-200 ${loading ? "opacity-60" : ""}`}>
        {data.found === 0 ? (
          <div className="sheet p-10 text-center">
            <p className="text-lg font-semibold">No leads match these filters</p>
            <Button variant="outline" className="mt-4" onClick={() => set(EMPTY)}>Clear filters</Button>
          </div>
        ) : current.view === "table" ? (
          <LeadsTable leads={data.rows} first={data.first} found={data.found} page={data.page} pages={data.pages} onPage={(page) => { set({ page }); window.scrollTo({ top: 0 }); }} />
        ) : (
          <Board columns={columns} onMove={move} onMore={() => set({ show: filters.show + 25 })} />
        )}
      </div>
    </div>
  );
}
