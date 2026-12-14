"use client";

import { Plus, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { RecordedTag, usePlayback } from "@/components/app/recorded";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf } from "@/lib/client-api";
import { label } from "@/lib/format";
import { TEST_EXAMPLE } from "@/lib/llm/examples";
import { GOALS } from "@/lib/outreach";

type Words = { subject: string; body: string; idea?: string };
const EMPTY: Words = { subject: "", body: "" };

export function NewTest({ sample }: { sample: boolean }) {
  const router = useRouter();
  const { keyless } = usePlayback();
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState({ ...TEST_EXAMPLE, step: String(TEST_EXAMPLE.step) });
  const [words, setWords] = useState({ a: EMPTY, b: EMPTY });
  const [ai, setAi] = useState({ used: false, recorded: false });
  const [error, setError] = useState("");
  const [writing, write] = useTransition();
  const [saving, save] = useTransition();
  const attempt = (start: typeof write, work: () => Promise<void>) => start(async () => {
    setError("");
    try {
      await work();
    } catch (e) {
      setError(messageOf(e));
    }
  });
  const set = (v: "a" | "b", change: Partial<Words>) => {
    setWords((w) => ({ ...w, [v]: { ...w[v], ...change } }));
    setAi({ used: false, recorded: false }); // Once a person changes it, the words are theirs.
  };
  const pick = (change: Partial<typeof what>) => setWhat((w) => ({ ...w, ...change }));
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <DialogTrigger render={<Button />}><Plus /> New test</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Compare two versions</DialogTitle>
          <DialogDescription>Use {"{name}"} for the lead&rsquo;s first name and {"{product}"} for what they asked about.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-5" onSubmit={(e) => {
          e.preventDefault();
          attempt(save, async () => {
            const side = ({ subject, body }: Words) => ({ subject, body });
            await api("/api/message-tests", "POST", { ...what, a: side(words.a), b: side(words.b), created_by: ai.used ? "ai" : "user", recorded: ai.recorded });
            setOpen(false);
            setWords({ a: EMPTY, b: EMPTY });
            toast.success("Test started. New drafts are split between the two.");
            router.refresh();
          });
        }}>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr]">
            <div className="grid gap-2"><Label htmlFor="test-goal">Goal of the follow-up</Label><NativeSelect id="test-goal" className="w-full" value={what.goal} onChange={(e) => pick({ goal: e.target.value as typeof what.goal })}>{GOALS.map((g) => <option key={g}>{g}</option>)}</NativeSelect></div>
            <div className="grid gap-2"><Label htmlFor="test-step">Message</Label><NativeSelect id="test-step" className="w-full" value={what.step} onChange={(e) => pick({ step: e.target.value })}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</NativeSelect></div>
            <div className="grid gap-2"><Label htmlFor="test-channel">Channel</Label><NativeSelect id="test-channel" className="w-full" value={what.channel} onChange={(e) => pick({ channel: e.target.value as typeof what.channel })}>{["whatsapp", "email", "instagram", "linkedin"].map((c) => <option key={c} value={c}>{label(c)}</option>)}</NativeSelect></div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" disabled={writing} onClick={() => attempt(write, async () => {
              const { a, b, recorded } = await api<{ a: Words; b: Words; recorded: boolean }>("/api/message-tests/write", "POST", what);
              setWords({ a, b });
              setAi({ used: true, recorded });
            })}><Sparkles /> {writing ? "Writing both…" : "Write both with AI"}</Button>
            {ai.recorded && <RecordedTag />}
            {sample && keyless && <p className="text-sm text-muted-foreground">Without an AI key this works for &ldquo;{TEST_EXAMPLE.goal}&rdquo;, message {TEST_EXAMPLE.step} on {label(TEST_EXAMPLE.channel)}.</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["a", "b"] as const).map((v) => (
              <fieldset key={v} className="grid content-start gap-2">
                <legend className="mb-2 text-sm font-medium">Version {v.toUpperCase()}</legend>
                {ai.used && words[v].idea && <p className="text-sm text-muted-foreground">{words[v].idea}</p>}
                {what.channel === "email" && <Input aria-label={`Subject of version ${v.toUpperCase()}`} placeholder="Subject" maxLength={200} required value={words[v].subject} onChange={(e) => set(v, { subject: e.target.value })} />}
                <Textarea aria-label={`Text of version ${v.toUpperCase()}`} rows={6} maxLength={900} required value={words[v].body} onChange={(e) => set(v, { body: e.target.value })} />
              </fieldset>
            ))}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={saving || writing} className="justify-self-end px-4">{saving ? "Starting…" : "Start test"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
