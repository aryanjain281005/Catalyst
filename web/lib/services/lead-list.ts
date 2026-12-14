import { z } from "zod";
import type { Db } from "@/lib/data/provider";
import { LEAD_SOURCES, LEAD_STATUSES, type LeadStatus } from "@/lib/data/types";
import { listLeads, type ScoredLead } from "./leads";

export const PAGE_SIZE = 50;
/** Cards a board column starts with, and how many more each click adds. */
export const COLUMN_SIZE = 25;

/** What the address of the leads page can hold. Anything unknown falls back to the default, so an old link still opens. */
export const filtersSchema = z.object({
  view: z.enum(["table", "board"]).catch("table"),
  q: z.string().trim().max(100).catch(""),
  status: z.enum(["open", "all", ...LEAD_STATUSES]).catch("open"),
  source: z.enum(["", ...LEAD_SOURCES]).catch(""),
  band: z.enum(["", "hot", "warm", "cold"]).catch(""),
  page: z.coerce.number().int().min(1).catch(1),
  /** How many cards each board column shows. */
  show: z.coerce.number().int().min(COLUMN_SIZE).max(1000).catch(COLUMN_SIZE),
});
export type LeadFilters = z.output<typeof filtersSchema>;

const isOpen = (l: ScoredLead) => l.status !== "won" && l.status !== "lost";

export function matches(l: ScoredLead, { view, q, status, source, band }: Omit<LeadFilters, "page" | "show">) {
  const query = q.toLowerCase();
  return (!query || [l.name, l.email, l.phone, l.instagram, l.interest].some((v) => v?.toLowerCase().includes(query)))
    && (!source || l.source === source) && (!band || l.band === band)
    // The board shows every stage side by side.
    && (view === "board" || status === "all" || (status === "open" ? isOpen(l) : l.status === status));
}

export type Column = { status: LeadStatus; count: number; value: number; leads: ScoredLead[] };

/** One screen of leads. Only these rows travel to the browser, however many the business has. */
export async function leadPage(db: Db, filters: LeadFilters, now = new Date()) {
  const all = await listLeads(db, now);
  const found = all.filter((l) => matches(l, filters));
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(filters.page, pages);
  const board = filters.view === "board";
  return {
    total: all.length, hot: all.filter((l) => l.band === "hot" && isOpen(l)).length, unscored: all.filter((l) => l.priority === null).length,
    found: found.length, page, pages,
    /** The place of the first row in the whole list, starting at 1. */
    first: (page - 1) * PAGE_SIZE + 1,
    rows: board ? [] : found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    columns: !board ? [] : LEAD_STATUSES.map((status): Column => {
      const own = found.filter((l) => l.status === status);
      return { status, count: own.length, value: own.reduce((sum, l) => sum + l.est_value, 0), leads: own.slice(0, filters.show) };
    }),
  };
}
export type LeadPage = Awaited<ReturnType<typeof leadPage>>;
