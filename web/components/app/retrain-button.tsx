"use client";

import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import type { FitModel } from "@/lib/data/types";

export function RetrainButton({ again, disabled }: { again: boolean; disabled: boolean }) {
  const [pending, run] = useAction();
  return (
    <Button variant={again ? "outline" : "default"} disabled={pending || disabled} onClick={() => run(async () => {
      const { n } = await api<FitModel>("/api/fit-model", "POST");
      return `Learned from ${n} closed leads. Every Fit score is up to date.`;
    })}>{pending ? "Learning…" : again ? "Retrain on my results" : "Train on my results"}</Button>
  );
}
