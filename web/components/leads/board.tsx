"use client";

import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LEAD_STATUSES, type LeadStatus } from "@/lib/data/types";
import { label, money } from "@/lib/format";
import type { ScoredLead } from "@/lib/services/leads";
import { BandTag, ScoreBars } from "./score";

const VISIBLE = 12;

export function Board({ leads, onMove }: { leads: ScoredLead[]; onMove: (lead: ScoredLead, status: LeadStatus) => void }) {
  const [dragging, setDragging] = useState<ScoredLead | null>(null);
  // A click opens the lead; only a real drag moves it.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }),
  );
  return (
    <DndContext
      id="lead-board"
      sensors={sensors}
      onDragStart={({ active }) => setDragging(leads.find((l) => l.id === active.id) ?? null)}
      onDragCancel={() => setDragging(null)}
      onDragEnd={({ over }) => {
        if (dragging && over) onMove(dragging, over.id as LeadStatus);
        setDragging(null);
      }}
    >
      <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-4">
        {LEAD_STATUSES.map((status) => <Column key={status} status={status} leads={leads.filter((l) => l.status === status)} />)}
      </div>
      <DragOverlay>{dragging && <Card lead={dragging} lifted />}</DragOverlay>
    </DndContext>
  );
}

function Column({ status, leads }: { status: LeadStatus; leads: ScoredLead[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const [all, setAll] = useState(false);
  const shown = all ? leads : leads.slice(0, VISIBLE);
  return (
    <section ref={setNodeRef} aria-label={label(status)} className={`flex w-[17rem] shrink-0 snap-start flex-col rounded-lg p-2 transition-colors ${isOver ? "bg-yellow" : "bg-tint"}`}>
      <header className="px-2 pt-1 pb-3">
        <h2>{label(status)} <span className="font-normal text-muted-foreground tabular-nums">{leads.length}</span></h2>
        <p className="text-sm text-muted-foreground tabular-nums">{money(leads.reduce((sum, l) => sum + l.est_value, 0))}</p>
      </header>
      <div className="grid gap-2">
        {shown.map((l) => <DraggableCard key={l.id} lead={l} />)}
        {leads.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted-foreground">Drop a lead here</p>}
      </div>
      {leads.length > VISIBLE && (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 rounded-md py-2 text-sm font-medium text-primary hover:underline">
          {all ? "Show fewer" : `Show ${leads.length - VISIBLE} more`}
        </button>
      )}
    </section>
  );
}

function DraggableCard({ lead }: { lead: ScoredLead }) {
  const router = useRouter();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`${lead.name}. Press Enter to open, Space to pick up and move.`}
      onClick={() => router.push(`/leads/${lead.id}`)}
      onKeyDown={(e) => (e.key === "Enter" ? router.push(`/leads/${lead.id}`) : listeners?.onKeyDown?.(e))}
      className={`rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring ${isDragging ? "opacity-30" : ""}`}
    >
      <Card lead={lead} />
    </div>
  );
}

function Card({ lead, lifted = false }: { lead: ScoredLead; lifted?: boolean }) {
  return (
    <div className={`cursor-grab rounded-md bg-card p-3 transition-transform duration-200 ease-(--ease) ${lifted ? "rotate-3 shadow-[0_18px_40px_-12px_rgb(21_16_61/0.45)]" : "hover:-translate-y-0.5"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{lead.name}</p>
          <p className="truncate text-xs text-muted-foreground">{lead.interest}, {money(lead.est_value)}</p>
        </div>
        <span className="figure text-4xl text-overprint">{lead.priority ?? "–"}</span>
      </div>
      <div className="mt-3"><ScoreBars fit={lead.fit} engagement={lead.engagement} /></div>
      <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground"><BandTag band={lead.band} />{label(lead.source)}</div>
    </div>
  );
}
