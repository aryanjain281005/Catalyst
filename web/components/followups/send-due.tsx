"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { api, messageOf } from "@/lib/client-api";

/** Handles messages or posts whose time has come, when the page opens and once a minute while it stays open. On a live site the database does the same with no page open. */
export function SendDue({ due, path = "/api/followups/run-due", noun = "message" }: { due: number; path?: string; noun?: "message" | "post" }) {
  const router = useRouter();
  const busy = useRef(false);
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 60_000);
    return () => clearInterval(timer);
  }, [router]);
  useEffect(() => {
    if (due === 0 || busy.current) return;
    busy.current = true;
    api<{ sent?: number; ready: number; failed?: number }>(path, "POST")
      .then(({ sent, ready, failed }) => {
        const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? `${noun} ${one}` : `${noun}s ${many}`}`;
        if (sent) toast.success(count(sent, "was due and went out", "were due and went out"));
        if (ready) toast.info(count(ready, "is due and ready for you", "are due and ready for you"));
        if (failed) toast.error(count(failed, "couldn't be sent", "couldn't be sent"));
        router.refresh();
      })
      .catch((error) => toast.error(messageOf(error)))
      .finally(() => { busy.current = false; });
  }, [due, path, noun, router]);
  return null;
}
