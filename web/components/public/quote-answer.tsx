"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { api, messageOf } from "@/lib/client-api";

/** The customer's yes or no. Nothing else on the page can change anything. */
export function QuoteAnswer({ token, words }: { token: string; words: { yes: string; no: string; sure: string; error: string } }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const answer = (accept: boolean) => start(async () => {
    try {
      setError("");
      await api(`/api/public/quotes/${token}`, "POST", { accept });
      router.refresh();
    } catch (e) {
      setError(messageOf(e) || words.error);
    }
  });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-3">
        <Button size="lg" disabled={pending} onClick={() => answer(true)}>{words.yes}</Button>
        {asking ? <Button size="lg" variant="outline" disabled={pending} onClick={() => answer(false)}>{words.sure}</Button> : <Button size="lg" variant="ghost" disabled={pending} onClick={() => setAsking(true)}>{words.no}</Button>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
