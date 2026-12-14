"use client";

import { Check, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { RecordedTag } from "@/components/app/recorded";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, messageOf } from "@/lib/client-api";
import { AGENTS, type Agent, type AiGeneration, type CampaignRun } from "@/lib/data/types";
import type { AgentOutput } from "@/lib/services/campaigns";
import { PlatformTag } from "../calendar/platform";

const ROLE: Record<Agent, { name: string; job: string; busy: string }> = {
  supervisor: { name: "Supervisor", job: "Sets the angle and briefs the team", busy: "Planning the angle" },
  researcher: { name: "Researcher", job: "Reads your lead and campaign records", busy: "Reading your records" },
  writer: { name: "Writer", job: "Writes the posts, email and ad", busy: "Writing posts, an email and an ad" },
  reviewer: { name: "Reviewer", job: "Checks it against the brief, and can send it back once", busy: "Checking the draft" },
};

type Step = Pick<AiGeneration, "id" | "agent" | "model" | "latency_ms" | "attempts" | "output">;

export function RunProgress({ run, steps }: { run: CampaignRun; steps: Step[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const calling = useRef<string | null>(null);
  const position = `${run.current_step} ${run.revision_count}`;

  const next = useCallback(async () => {
    if (calling.current === position) return;
    calling.current = position;
    setError("");
    try {
      await api(`/api/campaign-runs/${run.id}/next`, "POST");
      router.refresh();
    } catch (e) {
      calling.current = null;
      setError(messageOf(e));
    }
  }, [position, run.id, router]);

  useEffect(() => {
    // Wait a tick, so a page that closes at once doesn't start a step.
    if (run.current_step === "done") return;
    const timer = setTimeout(() => void next(), 50);
    return () => clearTimeout(timer);
  }, [run.current_step, next]);

  const done = run.current_step === "done";
  // After a revision the steps are longer than the four agents, so show what ran, then what is left.
  const left = done ? [] : AGENTS.slice(AGENTS.indexOf(run.current_step as Agent));
  return (
    <ol className="grid max-w-3xl">
      {steps.map((s, i) => {
        const agent = s.agent as Agent;
        const again = steps.slice(0, i).some((x) => x.agent === agent);
        return (
          <Row key={s.id} last={done && i === steps.length - 1} icon={<Check className="size-4" />} tone="bg-primary text-primary-foreground" title={`${ROLE[agent].name}${again ? ", second round" : ""}`}
            note={<>{`${s.model.split("/").at(-1)}, ${(s.latency_ms / 1000).toFixed(1)} s${s.attempts > 1 ? `, corrected ${s.attempts - 1 === 1 ? "once" : `${s.attempts - 1} times`}` : ""}`}<RecordedTag className="ml-2" /></>}>
            <Output agent={agent} output={s.output} />
          </Row>
        );
      })}
      {left.map((agent, i) => {
        const active = i === 0;
        const again = steps.some((s) => s.agent === agent);
        return (
          <Row key={agent} last={i === left.length - 1} title={`${ROLE[agent].name}${again ? ", second round" : ""}`} note={active && !error ? `${ROLE[agent].busy}…` : ROLE[agent].job}
            icon={active && !error ? <LoaderCircle className="size-4 animate-spin" /> : <span className="size-2 rounded-full bg-current" />} tone={active ? "bg-accent text-accent-foreground" : "bg-secondary text-muted-foreground"}>
            {active && error && <div role="alert" className="grid justify-items-start gap-3 text-sm"><p className="text-destructive">{error}</p><Button onClick={() => void next()}>Try this step again</Button></div>}
          </Row>
        );
      })}
      {done && run.campaign_id && (
        <li className="mt-8 flex flex-wrap items-center gap-4 rounded-lg bg-accent p-5 text-accent-foreground">
          <p className="flex-1 font-medium">Your campaign is ready to check. Nothing is scheduled until you launch it.</p>
          <Link href={`/campaigns/${run.campaign_id}`} className={buttonVariants({ size: "lg" })}>Open the campaign</Link>
        </li>
      )}
    </ol>
  );
}

function Row({ icon, tone, title, note, last, children }: { icon: React.ReactNode; tone: string; title: string; note: React.ReactNode; last: boolean; children?: React.ReactNode }) {
  return (
    <li className="relative flex gap-4 pb-8">
      {!last && <span className="absolute top-10 bottom-1 left-[1.1rem] w-px bg-border" aria-hidden />}
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${tone}`} aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1 pt-1">
        <h2 className="text-xl">{title}</h2>
        <p className="text-sm text-muted-foreground">{note}</p>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </li>
  );
}

function Output({ agent, output }: { agent: Agent; output: unknown }) {
  if (agent === "supervisor") {
    const o = output as AgentOutput["supervisor"];
    return <div className="grid max-w-prose gap-2 text-sm"><p className="text-base font-semibold">{o.name}: {o.key_message}</p><p>{o.audience}</p></div>;
  }
  if (agent === "researcher") return <ul className="grid max-w-prose gap-1.5 text-sm">{(output as AgentOutput["researcher"]).findings.map((f) => <li key={f.insight} className="border-l-2 border-cyan pl-3">{f.insight}</li>)}</ul>;
  if (agent === "writer") {
    const o = output as AgentOutput["writer"];
    return (
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-primary">{o.posts.length} posts, 1 email and 1 ad</summary>
        <ul className="mt-3 grid gap-3">{o.posts.map((p, i) => <li key={i}><PlatformTag platform={p.platform} /><p className="mt-0.5">{p.caption}</p></li>)}<li><p className="font-medium">Email: {o.email.subject}</p><p className="whitespace-pre-line">{o.email.body}</p></li><li><p className="font-medium">Ad: {o.ad.headline}</p><p>{o.ad.body}</p></li></ul>
      </details>
    );
  }
  const o = output as AgentOutput["reviewer"];
  return (
    <div className="grid max-w-prose gap-2 text-sm">
      <p><strong>{o.approved ? "Approved." : "Asked for changes."}</strong> {o.summary}</p>
      {o.fixes.length > 0 && <ul className="grid gap-1.5">{o.fixes.map((f) => <li key={f.where + f.fix} className="border-l-2 border-magenta pl-3"><span className="font-medium">{f.where}:</span> {f.problem} {f.fix}</li>)}</ul>}
    </div>
  );
}
