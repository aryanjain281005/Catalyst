"use client";

import { useRef } from "react";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client-api";

/** One day of numbers from the ad account. Leads and orders are counted by the app itself. */
export function LogResults({ id, today }: { id: string; today: string }) {
  const [pending, run] = useAction();
  const form = useRef<HTMLFormElement>(null);
  const field = (name: string, text: string, props: React.ComponentProps<"input"> = {}) => (
    <div className="grid gap-2"><Label htmlFor={`result-${name}`}>{text}</Label><Input id={`result-${name}`} name={name} type="number" min={0} required {...props} /></div>
  );
  return (
    <form ref={form} className="mt-4 grid grid-cols-2 items-end gap-3 sm:grid-cols-5" onSubmit={(e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.currentTarget));
      run(async () => {
        await api(`/api/campaigns/${id}/metrics`, "POST", values);
        form.current?.reset();
        return "Results saved";
      });
    }}>
      {field("day", "Day", { type: "date", max: today, defaultValue: today })}
      {field("spend", "Spent in ₹", { step: "any" })}
      {field("impressions", "Impressions", { step: 1 })}
      {field("clicks", "Clicks", { step: 1 })}
      <Button type="submit" variant="outline" disabled={pending}>{pending ? "Saving…" : "Save day"}</Button>
    </form>
  );
}
