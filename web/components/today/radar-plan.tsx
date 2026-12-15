"use client";

import { useRouter } from "next/navigation";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";

/** Makes the group of last year's buyers and opens the campaign builder with it chosen. */
export function RadarPlan({ festival, name }: { festival: string; name: string }) {
  const router = useRouter();
  const [pending, run] = useAction();
  return (
    <Button variant="outline" disabled={pending} aria-label={`Plan a campaign for ${name}`} onClick={() => run(async () => {
      const plan = await api<{ segment_id: string; goal: string } | null>(`/api/radar/${festival}`, "POST");
      if (!plan) return "This festival is no longer on the radar";
      router.push(`/campaigns/new?segment=${plan.segment_id}&goal=${encodeURIComponent(plan.goal)}`);
      return "Group made: last year's buyers who agreed to offers";
    })}>{pending ? "Making the group…" : "Plan a campaign"}</Button>
  );
}
