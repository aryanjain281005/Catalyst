"use client";

import { Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { api, ApiError, messageOf } from "@/lib/client-api";
import { BUYER_TYPES, LEAD_SOURCES, type Lead } from "@/lib/data/types";
import { label } from "@/lib/format";

/** The fields a lead has, for adding one and for editing one. */
function LeadFields({ lead }: { lead?: Lead }) {
  const field = (name: keyof Lead & string, text: string, props: React.ComponentProps<"input"> = {}) => (
    <div className="grid gap-2"><Label htmlFor={`lead-${name}`}>{text}</Label><Input id={`lead-${name}`} name={name} defaultValue={String(lead?.[name] ?? "")} className="h-9" {...props} /></div>
  );
  return (
    <>
      {field("name", "Name", { required: true, maxLength: 160 })}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("email", "Email", { type: "email" })}
        {field("phone", "Phone", { type: "tel" })}
        <div className="grid gap-2">
          <Label htmlFor="lead-source">Source</Label>
          <NativeSelect id="lead-source" name="source" defaultValue={lead?.source ?? "website"}>
            {LEAD_SOURCES.filter((s) => s !== "import" || lead?.source === "import").map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </NativeSelect>
        </div>
        {field("est_value", "Order value in ₹", { type: "number", min: 0, step: "any" })}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("interest", "Interested in", { maxLength: 200 })}
        <div className="grid gap-2">
          <Label htmlFor="lead-buyer_type">Who is buying</Label>
          <NativeSelect id="lead-buyer_type" name="buyer_type" defaultValue={lead?.buyer_type ?? ""}>
            <option value="">Not sure</option>
            {BUYER_TYPES.map((b) => <option key={b} value={b}>{label(b)}</option>)}
          </NativeSelect>
        </div>
      </div>
      {lead && (
        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-2 text-sm text-muted-foreground">From your website statistics. Leave empty if you don&rsquo;t know.</legend>
          {field("visits", "Visits", { type: "number", min: 0, step: 1 })}
          {field("time_on_site", "Seconds on site", { type: "number", min: 0, step: "any" })}
          {field("pages_per_visit", "Pages per visit", { type: "number", min: 0, step: "any" })}
        </fieldset>
      )}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="do_not_email" defaultChecked={lead?.do_not_email} className="size-4 accent-primary" /> Doesn&rsquo;t want email</label>
    </>
  );
}

const read = (form: HTMLFormElement) => {
  const data = new FormData(form);
  return { ...Object.fromEntries(data), do_not_email: data.has("do_not_email") };
};

export function AddLead() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  /** Someone with this email or phone is already in the list. */
  const [same, setSame] = useState<{ id: string; name: string } | null>(null);
  const [pending, start] = useTransition();
  const reset = () => { setError(""); setSame(null); };
  const add = (form: HTMLFormElement, anyway = false) => start(async () => {
    reset();
    try {
      const { lead, scored } = await api<{ lead: Lead; scored: boolean }>("/api/leads", "POST", { ...read(form), anyway });
      toast.success(scored ? `${lead.name} added and scored` : `${lead.name} added. Scoring is unavailable, so score them later.`);
      setOpen(false);
      router.push(`/leads/${lead.id}`);
    } catch (e) {
      setError(messageOf(e));
      if (e instanceof ApiError && e.data.duplicate) setSame(e.data.duplicate as { id: string; name: string });
    }
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); reset(); }}>
      <DialogTrigger render={<Button />}><Plus /> Add lead</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a lead</DialogTitle>
          <DialogDescription>Add an email or a phone number so you can reach them.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onChange={() => same && reset()} onSubmit={(e) => { e.preventDefault(); add(e.currentTarget); }}>
          <LeadFields />
          {error && <p role="alert" className={same ? "text-sm" : "text-sm text-destructive"}>{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {same ? (
              <>
                <Button type="button" variant="outline" disabled={pending} onClick={(e) => add(e.currentTarget.form!, true)}>Add anyway</Button>
                <Link href={`/leads/${same.id}`} className={buttonVariants()}>Open {same.name}</Link>
              </>
            ) : <Button type="submit" disabled={pending} className="px-4">{pending ? "Adding…" : "Add lead"}</Button>}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditLead({ lead }: { lead: Lead }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = (work: () => Promise<void>) => start(async () => {
    setError("");
    try {
      await work();
    } catch (e) {
      setError(messageOf(e));
    }
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setDeleting(false); setError(""); }}>
      <DialogTrigger render={<Button variant="outline" />}><Pencil /> Edit</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{deleting ? `Delete ${lead.name}?` : `Edit ${lead.name}`}</DialogTitle>
          <DialogDescription>{deleting ? "Their scores, timeline and follow-ups are deleted too. This can't be undone." : "A change to the source or the website numbers gives a new Fit score."}</DialogDescription>
        </DialogHeader>
        {deleting ? (
          <div className="flex flex-wrap justify-end gap-2">
            {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
            <Button variant="outline" disabled={pending} onClick={() => setDeleting(false)}>Keep lead</Button>
            <Button variant="destructive" disabled={pending} onClick={() => run(async () => {
              await api(`/api/leads/${lead.id}`, "DELETE");
              toast.success(`${lead.name} deleted`);
              router.replace("/leads");
            })}>{pending ? "Deleting…" : "Delete lead"}</Button>
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={(e) => {
            e.preventDefault();
            const values = read(e.currentTarget);
            run(async () => {
              await api(`/api/leads/${lead.id}`, "PATCH", values);
              toast.success("Changes saved");
              setOpen(false);
              router.refresh();
            });
          }}>
            <LeadFields lead={lead} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap justify-between gap-2">
              <Button type="button" variant="destructive" disabled={pending} onClick={() => setDeleting(true)}>Delete lead</Button>
              <Button type="submit" disabled={pending} className="px-4">{pending ? "Saving…" : "Save changes"}</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
