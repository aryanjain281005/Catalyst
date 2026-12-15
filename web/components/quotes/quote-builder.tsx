"use client";

import { Plus, ReceiptIndianRupee, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf } from "@/lib/client-api";
import type { Product } from "@/lib/data/types";
import { fullDate, money } from "@/lib/format";
import { advanceOf } from "@/lib/quote-math";

type Line = { product_id: string | null; description: string; qty: string; unit_price: string };
export type QuoteStart = {
  items: { product_id: string | null; description: string; qty: number; unit_price: number }[];
  needed_by: string | null; created_from_extraction: string | null; from: { quote: string; said_at: string } | null;
};

const whole = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : NaN);

/** A sheet for a quote. It starts from what the customer asked for in the chat, and every amount is worked out as you type. */
export function QuoteBuilder({ leadId, name, start, products, variant = "default" }: { leadId: string; name: string; start: QuoteStart; products: Product[]; variant?: "default" | "outline" }) {
  const id = useId();
  const router = useRouter();
  const fresh = () => start.items.map((i) => ({ ...i, qty: String(i.qty), unit_price: String(i.unit_price) }));
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>(fresh);
  const [discount, setDiscount] = useState("0");
  const [advance, setAdvance] = useState("50");
  const [error, setError] = useState("");
  const [pending, begin] = useTransition();
  const set = (i: number, patch: Partial<Line>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const pickProduct = (i: number, value: string) => {
    const p = products.find((x) => x.id === value);
    set(i, p ? { product_id: p.id!, description: p.name, unit_price: String(p.price) } : { product_id: null });
  };
  const sums = lines.map((l) => whole(l.qty) * whole(l.unit_price));
  const subtotal = sums.reduce((t, n) => t + n, 0);
  const total = subtotal - (whole(discount) || 0);
  const ready = sums.every(Number.isFinite) && total >= 0;
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setError(""); if (next) setLines(fresh()); }}>
      <DialogTrigger render={<Button variant={variant} />}><ReceiptIndianRupee /> Make a quote</DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Quote for {name}</DialogTitle>
          <DialogDescription>
            {start.from ? <>From the chat on {fullDate(start.from.said_at)}: &ldquo;{start.from.quote}&rdquo;</> : "Prices come from your product list. Change anything before you save."}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-5" onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setError("");
          begin(async () => {
            try {
              await api(`/api/leads/${leadId}/quotes`, "POST", {
                items: lines, discount, advance_pct: advance, valid_days: form.get("valid_days"), needed_by: form.get("needed_by"), notes: form.get("notes"),
                created_from_extraction: start.created_from_extraction,
              });
              setOpen(false);
              toast.success("Quote saved as a draft");
              router.refresh();
            } catch (err) {
              setError(messageOf(err));
            }
          });
        }}>
          <fieldset className="grid gap-3">
            <legend className="mb-1 text-sm font-medium">Lines</legend>
            {lines.map((line, i) => (
              <div key={i} className="grid grid-cols-[1fr_4.5rem_6.5rem_auto] items-end gap-2 max-sm:grid-cols-[1fr_1fr_auto] max-sm:border-b max-sm:pb-3">
                <div className="grid gap-1 max-sm:col-span-3">
                  <Label htmlFor={`${id}p${i}`} className="sr-only">Product on line {i + 1}</Label>
                  <NativeSelect id={`${id}p${i}`} value={line.product_id ?? ""} onChange={(e) => pickProduct(i, e.target.value)} className="w-full">
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name}, {money(p.price)}{p.unit && ` a ${p.unit}`}</option>)}
                    <option value="">Something else</option>
                  </NativeSelect>
                  {!line.product_id && <Input aria-label={`What line ${i + 1} is for`} value={line.description} onChange={(e) => set(i, { description: e.target.value })} placeholder="Design and delivery" maxLength={200} required />}
                </div>
                <div className="grid gap-1"><Label htmlFor={`${id}q${i}`} className="text-xs">Quantity</Label><Input id={`${id}q${i}`} inputMode="numeric" value={line.qty} onChange={(e) => set(i, { qty: e.target.value })} required /></div>
                <div className="grid gap-1"><Label htmlFor={`${id}u${i}`} className="text-xs">Price each, ₹</Label><Input id={`${id}u${i}`} inputMode="numeric" value={line.unit_price} onChange={(e) => set(i, { unit_price: e.target.value })} required /></div>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, n) => n !== i))}><X /></Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={lines.length >= 30}
              onClick={() => setLines([...lines, { product_id: products[0]?.id ?? null, description: products[0]?.name ?? "", qty: "1", unit_price: String(products[0]?.price ?? "") }])}><Plus /> Add a line</Button>
          </fieldset>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="grid gap-1.5"><Label htmlFor={`${id}d`}>Discount, ₹</Label><Input id={`${id}d`} inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label htmlFor={`${id}a`}>Advance, %</Label><Input id={`${id}a`} inputMode="numeric" value={advance} onChange={(e) => setAdvance(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label htmlFor={`${id}v`}>Valid for, days</Label><Input id={`${id}v`} name="valid_days" inputMode="numeric" defaultValue="7" /></div>
            <div className="grid gap-1.5"><Label htmlFor={`${id}n`}>Needed by</Label><Input id={`${id}n`} name="needed_by" type="date" defaultValue={start.needed_by ?? ""} /></div>
          </div>
          <div className="grid gap-1.5"><Label htmlFor={`${id}t`}>Note for the customer</Label><Textarea id={`${id}t`} name="notes" rows={2} maxLength={1000} placeholder="Matte finish, delivered to the hostel gate." /></div>
          <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 border-t pt-4 tabular-nums" aria-live="polite">
            <dt>Subtotal</dt><dd className="text-right">{Number.isFinite(subtotal) ? money(subtotal) : "Check the lines"}</dd>
            {whole(discount) > 0 && <><dt>Discount</dt><dd className="text-right">&minus;{money(whole(discount))}</dd></>}
            <dt className="font-semibold">Total</dt><dd className="text-right text-xl font-bold">{ready ? money(total) : "–"}</dd>
            <dt className="text-sm text-muted-foreground">Advance to start</dt><dd className="text-right text-sm text-muted-foreground">{ready && whole(advance) <= 100 ? money(advanceOf(total, whole(advance))) : "–"}</dd>
          </dl>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending || !ready} className="justify-self-end">{pending ? "Saving…" : "Save draft"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
