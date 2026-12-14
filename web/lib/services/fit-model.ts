import type { Db } from "@/lib/data/provider";
import type { Business, FitModel, Lead } from "@/lib/data/types";
import { Refused } from "@/lib/errors";
import { crossValidate, firstFacts, MIN_CLOSED, MIN_EACH, ownWeight, train, type Example } from "@/lib/scoring/own-model";
import { currentModel, listLeads } from "./leads";

const isClosed = (l: Lead) => l.status === "won" || l.status === "lost";

/** Learns from every won and lost lead, tests itself, and keeps the result as a new version. */
export async function retrain(db: Db, business: Business): Promise<FitModel> {
  const [leads, asked, previous, scores] = await Promise.all([
    // Ids are random, so this order has nothing to do with the outcome.
    db.list("leads", { in: { status: ["won", "lost"] }, order: { by: "id" } }),
    db.list("lead_activities", { eq: { type: "quote_requested" } }), currentModel(db), db.list("lead_scores"),
  ]);
  const won = leads.filter((l) => l.status === "won").length;
  if (leads.length < MIN_CLOSED) throw new Refused(`You have ${leads.length} won or lost leads. This needs at least ${MIN_CLOSED}.`);
  if (Math.min(won, leads.length - won) < MIN_EACH) throw new Refused(`You have ${won} won and ${leads.length - won} lost leads. This needs at least ${MIN_EACH} of each.`);
  // Oldest last, so each lead keeps its first request.
  const firstAsked = new Map(asked.toSorted((a, b) => b.occurred_at.localeCompare(a.occurred_at)).map((a) => [a.lead_id, a.occurred_at]));
  const examples: Example[] = leads.map((l) => ({ ...firstFacts(l, firstAsked.get(l.id)), won: l.status === "won" }));
  const products = business.products.map((p) => p.name);
  const { auc, std } = crossValidate(examples, products);
  const [model] = await db.insert("fit_models", [{
    version: (previous?.version ?? 0) + 1, coefficients: train(examples, products), cv_auc: auc, cv_std: std, n: leads.length, won,
  }]);
  // Explanations were written about the old scores.
  await Promise.all(scores.filter((s) => s.reason).map((s) => db.update("lead_scores", s.id, { reason: null, next_best_action: null, recorded: false })));
  return model;
}

/** What the profile page shows: how far along the shop is, and what its own results changed. */
export async function fitOverview(db: Db, now = new Date()) {
  const [model, leads] = await Promise.all([currentModel(db), listLeads(db, now)]);
  const closed = leads.filter(isClosed);
  const open = leads.filter((l) => !isClosed(l) && l.fit !== null);
  const average = (rows: typeof open, of: (l: (typeof open)[number]) => number) => Math.round(rows.reduce((s, l) => s + of(l), 0) / rows.length);
  return {
    model, weight: model ? ownWeight(model) : 0,
    closed: closed.length, won: closed.filter((l) => l.status === "won").length,
    sources: [...Map.groupBy(open, (l) => l.source)].map(([source, rows]) => ({
      source, leads: rows.length, before: average(rows, (l) => l.public_fit!), after: average(rows, (l) => l.fit!),
    })).sort((a, b) => b.leads - a.leads),
  };
}
