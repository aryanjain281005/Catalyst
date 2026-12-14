import { toCsv } from "@/lib/csv";
import type { Db } from "@/lib/data/provider";
import { label } from "@/lib/format";
import { indiaDay, toIndiaInput } from "@/lib/time";
import { listCampaigns } from "./campaigns";
import { matches, type LeadFilters } from "./lead-list";
import { listLeads } from "./leads";

/** Times as a spreadsheet reads them, in India. */
const at = (iso: string | null) => (iso ? toIndiaInput(iso).replace("T", " ") : "");
const yes = (v: boolean) => (v ? "Yes" : "No");
const plain = (language: string | null) => (language ? language[0].toUpperCase() + language.slice(1) : "");

/** The leads that the current filters show, on every page. The headings match what the import reads. */
export async function exportLeads(db: Db, filters: LeadFilters, now = new Date()) {
  const [leads, campaigns] = await Promise.all([listLeads(db, now), db.list("campaigns")]);
  const names = new Map(campaigns.map((c) => [c.id, c.name]));
  return toCsv(
    ["Name", "Email", "Phone", "Instagram", "Source", "Interested in", "Estimated value", "Campaign", "Buyer type", "Language", "Visits", "Time on site", "Pages per visit", "Do not email",
      "Stage", "Priority", "Fit", "Engagement", "Temperature", "Asked us to stop", "Added", "Last contacted", "Sample data"],
    leads.filter((l) => matches(l, filters)).map((l) => [
      l.name, l.email, l.phone, l.instagram, label(l.source), l.interest, l.est_value, names.get(l.campaign_id ?? "") ?? "", l.buyer_type && label(l.buyer_type), plain(l.language), l.visits, l.time_on_site, l.pages_per_visit, yes(l.do_not_email),
      label(l.status), l.priority, l.fit, l.engagement, l.band && label(l.band), yes(l.opted_out), at(l.created_at), at(l.last_contacted_at), yes(l.is_demo),
    ]),
  );
}

const STATUS: Record<string, string> = { sent_mock: "Sent in demo", due: "Waiting to be sent", replied: "Replied" };
/** One row for each follow-up message, newest follow-up first. */
export async function exportFollowups(db: Db) {
  const [leads, sequences, messages] = await Promise.all([db.list("leads"), db.list("sequences", { order: { by: "created_at", ascending: false } }), db.list("followup_messages")]);
  const names = new Map(leads.map((l) => [l.id, l.name]));
  const bySequence = Map.groupBy(messages, (m) => m.sequence_id);
  return toCsv(
    ["Lead", "Goal", "Message", "Channel", "Status", "Time", "Subject", "Text", "Test version", "Problem"],
    sequences.flatMap((s) => (bySequence.get(s.id) ?? []).toSorted((a, b) => a.step - b.step).map((m) => [
      names.get(m.lead_id), s.goal, m.step, label(m.channel), STATUS[m.status] ?? label(m.status), at(m.scheduled_at), m.subject, m.body, m.test_id && m.version?.toUpperCase(), m.error,
    ])),
  );
}

/** One row for each campaign, with the same figures as its page. */
export async function exportCampaigns(db: Db) {
  const { campaigns } = await listCampaigns(db);
  return toCsv(
    ["Campaign", "Code", "Goal", "Status", "Starts", "Ends", "Budget", "Spent", "Impressions", "Clicks", "Leads", "Orders", "Revenue", "Return %"],
    campaigns.map(({ results: r, ...c }) => [
      c.name, c.code, c.goal, label(c.status), c.starts_on, c.ends_on, c.budget, r.spend, r.impressions, r.clicks, r.leads, r.orders, r.revenue, r.roi === null ? "" : Math.round(r.roi * 100),
    ]),
  );
}

/** A CSV download. The mark at the start tells Excel that the file has ₹ and Hindi in it. */
export const csvFile = (name: string, csv: string, now = new Date()) => new Response(`﻿${csv}`, {
  headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}-${indiaDay(now)}.csv"`, "cache-control": "no-store" },
});
