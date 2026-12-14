"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { api, messageOf } from "@/lib/client-api";

/** Sends approved messages or posts whose time has come, when the page opens and once a minute while it stays open. */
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
    api<{ sent: number }>(path, "POST")
      .then(({ sent }) => {
        if (sent) toast.success(`${sent} scheduled ${sent === 1 ? `${noun} was` : `${noun}s were`} due and went out in demo`);
        router.refresh();
      })
      .catch((error) => toast.error(messageOf(error)))
      .finally(() => { busy.current = false; });
  }, [due, path, noun, router]);
  return null;
}
