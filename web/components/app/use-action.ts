"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { messageOf } from "@/lib/client-api";

/** Runs a change, refreshes the page data, and says how it went. `work` returns the success message. */
export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (work: () => Promise<string>) => start(async () => {
    try {
      const done = await work();
      router.refresh();
      toast.success(done);
    } catch (error) {
      toast.error(messageOf(error));
    }
  });
  return [pending, run] as const;
}
