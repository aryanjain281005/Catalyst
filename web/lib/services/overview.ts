import type { Db } from "@/lib/data/provider";
import { listLeads, topLeads } from "./leads";
import { LEAD_SOURCES, LEAD_STATUSES } from "@/lib/data/types";
import { DAY_MS } from "@/lib/time";

/** Headline numbers for the dashboard. Everything is counted from stored rows. */
export async function getOverview(db: Db, now = new Date()) {
  const [leads, activities, posts, messages] = await Promise.all([
    listLeads(db, now),
    db.list("lead_activities", { order: { by: "occurred_at", ascending: false }, limit: 8 }),
    db.list("social_posts", { eq: { status: "scheduled" }, gte: { scheduled_at: now.toISOString() }, order: { by: "scheduled_at" }, limit: 4 }),
    db.list("followup_messages", { eq: { status: "scheduled" } }),
  ]);
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const won = leads.filter((l) => l.status === "won");
  const closed = won.length + leads.filter((l) => l.status === "lost").length;
  const names = new Map(leads.map((l) => [l.id, l.name]));
  return {
    first: topLeads(leads, 5),
    total: leads.length,
    newThisWeek: leads.filter((l) => l.created_at >= weekAgo).length,
    revenue: won.reduce((sum, l) => sum + l.est_value, 0),
    openValue: leads.filter((l) => l.status !== "won" && l.status !== "lost").reduce((sum, l) => sum + l.est_value, 0),
    won: won.length,
    closed,
    followupsScheduled: messages.length,
    stages: LEAD_STATUSES.map((status) => ({ status, count: leads.filter((l) => l.status === status).length })),
    sources: LEAD_SOURCES.map((source) => {
      const from = leads.filter((l) => l.source === source);
      return { source, count: from.length, won: from.filter((l) => l.status === "won").length };
    }).filter((s) => s.count > 0).sort((a, b) => b.count - a.count),
    recent: activities.map((a) => ({ ...a, leadName: names.get(a.lead_id) ?? "Unknown lead" })),
    upcoming: posts,
  };
}
