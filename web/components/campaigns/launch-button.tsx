"use client";

import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";

export function LaunchButton({ id, posts }: { id: string; posts: number }) {
  const [pending, run] = useAction();
  return (
    <Button size="lg" className="px-4" disabled={pending} onClick={() => run(async () => {
      await api(`/api/campaigns/${id}`, "PATCH", { action: "launch" });
      return `Launched. ${posts} posts are on the calendar.`;
    })}>{pending ? "Launching…" : "Approve all and launch"}</Button>
  );
}
