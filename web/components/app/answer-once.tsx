"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client-api";
import { useAction } from "./use-action";

/** One question and a box for the answer. Saved answers are used in everything AI writes from then on. */
export function AnswerOnce({ question, after = "Saved. AI can use this from now on" }: { question: string; after?: string }) {
  const id = useId();
  const [answer, setAnswer] = useState("");
  const [pending, run] = useAction();
  return (
    <form className="grid gap-1.5" onSubmit={(e) => {
      e.preventDefault();
      run(async () => {
        await api("/api/business-facts", "POST", { question, answer });
        return after;
      });
    }}>
      <Label htmlFor={id} className="leading-snug">{question}</Label>
      <div className="flex flex-wrap gap-2">
        <Input id={id} value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={300} required className="min-w-0 flex-1 basis-48 bg-white text-key" />
        <Button type="submit" disabled={pending || !answer.trim()}>{pending ? "Saving…" : "Save answer"}</Button>
      </div>
    </form>
  );
}
