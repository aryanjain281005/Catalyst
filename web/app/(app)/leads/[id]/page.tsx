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
import { EditLead } from "@/components/leads/lead-form";
import { BandTag, ScoreDiscs } from "@/components/leads/score";
import { buttonVariants } from "@/components/ui/button";
import { requireContext } from "@/lib/context";
import type { ActivityType } from "@/lib/data/types";
import { ago, label, money, when } from "@/lib/format";
import { canAnswer } from "@/lib/llm/recorded";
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
  const explainable = canAnswer("lead_explanation", null, lead.name);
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
    <div className="grid grid-cols-1 gap-12">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/leads" className="text-sm font-semibold text-primary underline-offset-4 hover:underline">All leads</Link>
          <div className="flex flex-wrap items-center gap-3"><EditLead lead={lead} /><Link href={`/copilot?lead=${lead.id}`} className={buttonVariants({ variant: "outline" })}>Ask Copilot</Link><StageSelect id={lead.id} status={lead.status} /></div>
        </div>
        <section aria-labelledby="scores" className="mt-6 grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
          <div className="min-w-0">
            <BandTag band={lead.band} />
            <h1 className="mt-3 text-[clamp(3rem,2rem+4.6vw,6.5rem)] leading-[0.88]">{lead.name}</h1>
            <div className="mt-6 max-w-xl">
              {!score ? (
                <><p id="scores" className="mb-4 text-lg">The model hasn&rsquo;t scored this lead yet.</p><ScoreButton /></>
              ) : score.reason ? (
                <>
                  <h2 id="scores" className="text-3xl">{score.next_best_action}</h2>
                  <p className="mt-3">{score.reason}</p>
                  <p className="mt-3 mb-5 text-sm text-muted-foreground">{score.recorded && <RecordedTag className="mr-2" />}Written by AI from the facts on this page.</p>
                  {explainable && <ExplainButton id={lead.id} again />}
                </>
              ) : !explainable ? (
                <p id="scores" className="text-lg">Without an AI key, this demo has recorded explanations for the leads near the top of the list. The scores and reasons below work for every lead.</p>
              ) : (
                <><p id="scores" className="mb-5 text-lg">AI can put the score into plain English and suggest one next step.</p><ExplainButton id={lead.id} again={false} /></>
              )}
            </div>
          </div>
          <ScoreDiscs fit={lead.fit} engagement={lead.engagement} priority={lead.priority} className="mx-auto max-w-xl" />
        </section>
        <dl className="sheet mt-10 grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-3 xl:grid-cols-[repeat(6,auto)] xl:justify-between">
          {facts.map(([name, value]) => (
            <div key={name} className={`min-w-0 ${name === "Email" ? "max-sm:col-span-2" : ""}`}><dt className="text-sm text-muted-foreground">{name}</dt><dd className="mt-0.5 font-semibold wrap-anywhere">{value}</dd></div>
          ))}
        </dl>
      </header>

      <div className="grid grid-cols-1 gap-12 xl:grid-cols-[1.35fr_1fr]">
        <div className="grid grid-cols-1 content-start gap-12">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-2">
            <section aria-labelledby="fit">
              <h2 id="fit">Fit: {lead.fit ?? "not scored"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">How much this lead resembles ones that bought, according to the trained model.</p>
              {score && (
                <>
                  {score.basis === "source_only" && <p className="mt-3 text-sm font-semibold">Based on lead source only. We have no website data for this lead.</p>}
                  <ul className="mt-4 grid gap-4">
                    {score.contributions.map((c) => {
                      const width = (Math.abs(c.impact) / strongest) * 50;
                      return (
                        <li key={c.feature} className="text-sm">
                          <div className="flex justify-between gap-3"><span>{describeFact(c.feature, lead)}</span><span className="shrink-0 text-muted-foreground tabular-nums">{c.impact > 0 ? "+" : c.impact < 0 ? "−" : ""}{Math.abs(c.impact).toFixed(2)}</span></div>
                          <div className="relative mt-1.5 h-4 bg-secondary" aria-hidden>
                            <span className="absolute inset-y-0 left-1/2 z-1 w-0.5 -translate-x-1/2 bg-foreground" />
                            <span className={`absolute inset-y-0 ${c.impact >= 0 ? "left-1/2 bg-cyan" : "right-1/2 bg-chart-5"}`} style={{ width: `${width}%` }} />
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
              <h2 id="engagement">Engagement: {lead.engagement}</h2>
              <p className="mt-1 text-sm text-muted-foreground">Points for what they&rsquo;ve done lately. Each loses half its value every two weeks.</p>
              {engaged.optedOut ? (
                <p className="mt-4 text-sm">This lead asked not to be contacted, so engagement stays at zero.</p>
              ) : engaged.events.length === 0 ? (
                <p className="mt-4 text-sm">Nothing yet. Opens, replies, visits and quote requests will add points here.</p>
              ) : (
                <ul className="mt-4 divide-y">
                  {engaged.events.map((e) => (
                    <li key={`${e.type}${e.occurred_at}`} className="flex items-baseline gap-3 py-2 text-sm">
                      <span className="figure w-11 shrink-0 text-2xl text-magenta">+{Math.round(e.points)}</span>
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
              <h2 id="followups">Follow-ups</h2>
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

        <section aria-labelledby="timeline" className="sheet h-fit p-5 sm:p-6">
          <h2 id="timeline" className="mb-4 text-xl">Timeline</h2>
          <NoteForm id={lead.id} />
          <ol className="mt-6">
            {activities.map((a, i) => {
              const Icon = ICONS[a.type];
              return (
                <li key={a.id} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < activities.length - 1 && <span className="absolute top-8 bottom-0 left-4 w-px bg-input" aria-hidden />}
                  <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${a.type === "note" ? "bg-yellow text-key" : a.type === "reply_received" || a.type === "quote_requested" ? "bg-magenta text-white" : "bg-white"}`}><Icon className="size-4" aria-hidden /></span>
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
