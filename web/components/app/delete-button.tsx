"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Props = { label: string; /** What will be gone, as a question. */ question: string; pending: boolean; onDelete: () => void; variant?: "destructive" | "ghost"; size?: "default" | "sm" };

/** Asks once more before deleting, in the same place. */
export function DeleteButton({ label, question, pending, onDelete, variant = "destructive", size = "default" }: Props) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button type="button" variant={variant} size={size} disabled={pending} onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <div role="group" aria-label={question} className="flex flex-wrap items-center gap-2" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setAsking(false); } }}>
      <p className="text-sm font-medium" role="alert">{question}</p>
      <Button type="button" variant="outline" size={size} autoFocus onClick={() => setAsking(false)}>Keep it</Button>
      <Button type="button" variant="destructive" size={size} disabled={pending} onClick={onDelete}>Delete</Button>
    </div>
  );
}
