"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { api, messageOf } from "@/lib/client-api";

/** Sends approved messages whose time has come, when the page opens and once a minute while it stays open. */
export function SendDue({ due }: { due: number }) {
  const router = useRouter();
  const busy = useRef(false);
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 60_000);
    return () => clearInterval(timer);
  }, [router]);
  useEffect(() => {
    if (due === 0 || busy.current) return;
    busy.current = true;
    api<{ sent: number }>("/api/followups/run-due", "POST")
      .then(({ sent }) => {
        if (sent) toast.success(`${sent} scheduled ${sent === 1 ? "message was" : "messages were"} due and went out in demo`);
        router.refresh();
      })
      .catch((error) => toast.error(messageOf(error)))
      .finally(() => { busy.current = false; });
  }, [due, router]);
  return null;
}
