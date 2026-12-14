"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { api, messageOf } from "@/lib/client-api";
import { LEAD_SOURCES, type Lead } from "@/lib/data/types";
import { label } from "@/lib/format";

export function AddLead() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const field = (name: string, text: string, props: React.ComponentProps<"input"> = {}) => (
    <div className="grid gap-2"><Label htmlFor={`lead-${name}`}>{text}</Label><Input id={`lead-${name}`} name={name} className="h-9" {...props} /></div>
  );
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <DialogTrigger render={<Button className="h-9 px-3" />}><Plus /> Add lead</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a lead</DialogTitle>
          <DialogDescription>Website numbers are optional, but they make the Fit score more accurate.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const values = Object.fromEntries([...form].filter(([, v]) => v !== ""));
          start(async () => {
            try {
              const { lead, scored } = await api<{ lead: Lead; scored: boolean }>("/api/leads", "POST", { ...values, do_not_email: form.has("do_not_email") });
              toast.success(scored ? `${lead.name} added and scored` : `${lead.name} added. Scoring is unavailable, so score them later.`);
              setOpen(false);
              router.push(`/leads/${lead.id}`);
            } catch (e) {
              setError(messageOf(e));
            }
          });
        }}>
          {field("name", "Name", { required: true, maxLength: 160 })}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("email", "Email", { type: "email" })}
            {field("phone", "Phone", { type: "tel" })}
            <div className="grid gap-2">
              <Label htmlFor="lead-source">Source</Label>
              <NativeSelect id="lead-source" name="source" defaultValue="website">
                {LEAD_SOURCES.filter((s) => s !== "import").map((s) => <option key={s} value={s}>{label(s)}</option>)}
              </NativeSelect>
            </div>
            {field("est_value", "Order value in ₹", { type: "number", min: 0 })}
          </div>
          {field("interest", "Interested in", { maxLength: 200 })}
          <div className="grid gap-4 sm:grid-cols-3">
            {field("visits", "Site visits", { type: "number", min: 0 })}
            {field("time_on_site", "Seconds on site", { type: "number", min: 0 })}
            {field("pages_per_visit", "Pages per visit", { type: "number", min: 0, step: "0.1" })}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="do_not_email" className="size-4 accent-primary" /> Doesn&rsquo;t want email</label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending} className="h-9 justify-self-end px-4">{pending ? "Adding…" : "Add lead"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
