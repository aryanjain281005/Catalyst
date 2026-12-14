import {
  ArrowRightLeft, CircleOff, Eye, Globe, ListPlus, MousePointerClick, NotebookPen, ReceiptIndianRupee, Reply, Send, Target, type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordedTag } from "@/components/app/recorded";
import { DraftButton } from "@/components/followups/draft-button";
import { SequenceCard } from "@/components/followups/sequence-card";
import { ExplainButton, NoteForm, ScoreButton, StageSelect } from "@/components/leads/lead-actions";
import { BandTag, ScoreDiscs } from "@/components/leads/score";
import { buttonVariants } from "@/components/ui/button";
import { requireContext } from "@/lib/context";
import type { ActivityType } from "@/lib/data/types";
import { ago, label, money, when } from "@/lib/format";
import { describeFact } from "@/lib/scoring/describe";
import { leadFollowups } from "@/lib/services/followups";
import { getLead } from "@/lib/services/leads";

export const metadata: Metadata = { title: "Lead" };

const ICONS: Record<ActivityType, LucideIcon> = {
  created: ListPlus, note: NotebookPen, message_sent: Send, message_opened: Eye, link_clicked: MousePointerClick, reply_received: Reply,
  site_visit: Globe, quote_requested: ReceiptIndianRupee, opted_out: CircleOff, status_changed: ArrowRightLeft, scored: Target,
};

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const { db } = await requireContext();
  const detail = await getLead(db, (await params).id);
  if (!detail) notFound();
  const { lead, score, engaged, activities } = detail;
  const sequences = await leadFollowups(db, lead);
  const current = sequences.find((s) => s.status === "active") ?? sequences.find((s) => s.status === "draft");
  const strongest = Math.max(1, ...(score?.contributions.map((c) => Math.abs(c.impact)) ?? []));
  const facts: [string, string][] = [
    ["Interested in", lead.interest || "Not noted"],
    ["Order value", money(lead.est_value)],
    ["Source", label(lead.source)],
    ["Email", lead.email ? `${lead.email}${lead.do_not_email ? " (opted out)" : ""}` : "None"],
    ["Phone", lead.phone ?? "None"],
    ["Last contacted", lead.last_contacted_at ? ago(lead.last_contacted_at) : "Never"],
  ];

  return (
    <div className="grid grid-cols-1 gap-8">
      <header>
        <Link href="/leads" className="text-sm text-muted-foreground underline-offset-4 hover:underline">All leads</Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3"><h1 className="text-4xl">{lead.name}</h1><BandTag band={lead.band} /></div>
          <div className="flex items-center gap-3"><Link href={`/copilot?lead=${lead.id}`} className={buttonVariants({ variant: "outline" })}>Ask Copilot</Link><StageSelect id={lead.id} status={lead.status} /></div>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-3 xl:grid-cols-6">
          {facts.map(([name, value]) => (
            <div key={name} className="min-w-0"><dt className="text-sm text-muted-foreground">{name}</dt><dd className="truncate text-sm font-medium" title={value}>{value}</dd></div>
          ))}
        </dl>
      </header>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[1.35fr_1fr]">
        <div className="grid grid-cols-1 content-start gap-8">
          <section aria-labelledby="scores" className="grid items-center gap-8 rounded-lg border bg-card p-6 lg:grid-cols-2">
            <ScoreDiscs fit={lead.fit} engagement={lead.engagement} priority={lead.priority} />
            <div>
              <h2 id="scores" className="text-2xl">{score?.reason ? "What to do next" : "Why this score"}</h2>
              {!score ? (
                <><p className="mt-2 mb-4 text-sm text-muted-foreground">The model hasn&rsquo;t scored this lead yet.</p><ScoreButton /></>
              ) : score.reason ? (
                <>
                  <p className="mt-2 font-medium">{score.next_best_action}</p>
                  <p className="mt-3 text-sm text-muted-foreground">{score.reason}</p>
                  <p className="mt-3 mb-4 text-xs text-muted-foreground"><RecordedTag className="mr-2" />Written by AI from the facts on this page.</p>
                  <ExplainButton id={lead.id} again />
                </>
              ) : (
                <><p className="mt-2 mb-4 text-sm text-muted-foreground">Get the reasons below in plain English, with one suggested next step.</p><ExplainButton id={lead.id} again={false} /></>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            <section aria-labelledby="fit">
              <h2 id="fit" className="text-xl">Fit: {lead.fit ?? "not scored"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">How much this lead resembles ones that bought, according to the trained model.</p>
              {score && (
                <>
                  <ul className="mt-4 grid gap-4">
                    {score.contributions.map((c) => {
                      const width = (Math.abs(c.impact) / strongest) * 50;
                      return (
                        <li key={c.feature} className="text-sm">
                          <div className="flex justify-between gap-3"><span>{describeFact(c.feature, lead)}</span><span className="shrink-0 text-muted-foreground tabular-nums">{c.impact > 0 ? "+" : c.impact < 0 ? "−" : ""}{Math.abs(c.impact).toFixed(2)}</span></div>
                          <div className="relative mt-1.5 h-3 rounded-sm bg-secondary" aria-hidden>
                            <span className="absolute inset-y-0 left-1/2 w-px bg-muted-foreground/50" />
                            <span className={`absolute inset-y-0 ${c.impact >= 0 ? "left-1/2 rounded-r-sm bg-cyan" : "right-1/2 rounded-l-sm bg-chart-5"}`} style={{ width: `${width}%` }} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-4 text-xs text-muted-foreground">Bars to the right raised the score, bars to the left lowered it (SHAP values). Model {score.model_version}.</p>
                </>
              )}
            </section>
            <section aria-labelledby="engagement">
              <h2 id="engagement" className="text-xl">Engagement: {lead.engagement}</h2>
              <p className="mt-1 text-sm text-muted-foreground">Points for what they&rsquo;ve done lately. Each loses half its value every two weeks.</p>
              {engaged.optedOut ? (
                <p className="mt-4 text-sm">This lead asked not to be contacted, so engagement stays at zero.</p>
              ) : engaged.events.length === 0 ? (
                <p className="mt-4 text-sm">Nothing yet. Opens, replies, visits and quote requests will add points here.</p>
              ) : (
                <ul className="mt-4 divide-y">
                  {engaged.events.map((e) => (
                    <li key={`${e.type}${e.occurred_at}`} className="flex items-baseline gap-3 py-2.5 text-sm">
                      <span className="w-9 shrink-0 font-semibold tabular-nums">+{Math.round(e.points)}</span>
                      <span className="flex-1">{label(e.type)}</span>
                      <span className="text-muted-foreground">{ago(e.occurred_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section aria-labelledby="followups" className="grid grid-cols-1 gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="followups" className="text-xl">Follow-ups</h2>
              {!engaged.optedOut && current?.status !== "active" && <DraftButton lead={lead} again={Boolean(current)} variant={current ? "outline" : "default"} />}
            </div>
            {sequences.map((s) => <SequenceCard key={s.id} sequence={s} showLead={false} />)}
            {sequences.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {engaged.optedOut ? "This lead asked not to be contacted, so follow-ups are off." : "None yet. AI can draft a short sequence for you to approve."}
              </p>
            )}
          </section>
        </div>

        <section aria-labelledby="timeline" className="h-fit rounded-lg border bg-card p-6">
          <h2 id="timeline" className="mb-4 text-xl">Timeline</h2>
          <NoteForm id={lead.id} />
          <ol className="mt-6">
            {activities.map((a, i) => {
              const Icon = ICONS[a.type];
              return (
                <li key={a.id} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < activities.length - 1 && <span className="absolute top-8 bottom-0 left-4 w-px bg-border" aria-hidden />}
                  <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${a.type === "note" ? "bg-yellow/35" : "bg-accent text-accent-foreground"}`}><Icon className="size-4" aria-hidden /></span>
                  <div className="min-w-0 pt-1 text-sm">
                    <p className="break-words whitespace-pre-line">{a.body || label(a.type)}</p>
                    <p className="text-muted-foreground"><time dateTime={a.occurred_at} title={when(a.occurred_at)}>{ago(a.occurred_at)}</time>{a.channel && ` on ${label(a.channel)}`}{a.type === "note" && ", note"}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
