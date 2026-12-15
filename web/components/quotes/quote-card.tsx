"use client";

import { Check, Copy, CreditCard, MessageCircle, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { copyText } from "@/components/app/copy-buttons";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/client-api";
import { ORDER_STATUSES, type Order, type OrderStatus, type QuoteStatus } from "@/lib/data/types";
import { ago, day, money } from "@/lib/format";
import { ORDER_LABEL, QUOTE_LABEL } from "@/lib/quote-view";
import type { QuoteView } from "@/lib/services/quotes";

const TONE: Record<QuoteStatus, string> = { draft: "bg-muted", sent: "bg-cyan/15", viewed: "bg-cyan/25", accepted: "bg-yellow", declined: "bg-muted", expired: "bg-muted" };

type Sent = { url: string; text: string; whatsapp: string | null };

/** A payment box and stage picker for one order. Used on the lead page and on the Orders board. */
export function OrderControls({ order, advance, showDue = true }: { order: Order; advance: number; showDue?: boolean }) {
  const id = useId();
  const [pending, run] = useAction();
  const left = order.total - order.paid;
  const [amount, setAmount] = useState(String(order.paid === 0 && advance > 0 ? advance : left));
  const closed = order.status === "delivered" || order.status === "cancelled";
  const pay = (value: number, done: string) => run(async () => { await api(`/api/orders/${order.id}/payments`, "POST", { amount: value }); return done; });
  return (
    <div className="grid gap-3">
      <div>
        <div className="flex items-baseline justify-between gap-3 text-sm"><span><strong>{money(order.paid)}</strong> of {money(order.total)} paid</span>{left > 0 && <span className="text-muted-foreground">{money(left)} to collect</span>}</div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" role="presentation"><div className="h-full rounded-full bg-key" style={{ width: `${Math.round((order.paid / Math.max(1, order.total)) * 100)}%` }} /></div>
      </div>
      {left > 0 && order.status !== "cancelled" && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); pay(Number(amount), "Payment recorded"); }}>
          <div className="grid gap-1"><Label htmlFor={`${id}a`} className="text-xs">{order.paid === 0 ? "Advance received, ₹" : "Payment received, ₹"}</Label><Input id={`${id}a`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-32" /></div>
          <Button type="submit" variant="outline" disabled={pending || !/^\d+$/.test(amount)}><Check /> Record</Button>
          {order.paid > 0 && String(left) !== amount && <Button type="button" variant="ghost" disabled={pending} onClick={() => pay(left, "Marked paid in full")}>Paid in full</Button>}
        </form>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`${id}s`} className="text-sm">Stage</Label>
        <NativeSelect id={`${id}s`} value={order.status} disabled={pending || closed} onChange={(e) => run(async () => {
          await api(`/api/orders/${order.id}`, "PATCH", { status: e.target.value });
          return `Moved to ${ORDER_LABEL[e.target.value as OrderStatus].toLowerCase()}`;
        })}>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_LABEL[s]}</option>)}
        </NativeSelect>
        {showDue && order.due_on && !closed && <span className="text-sm text-muted-foreground">Due {day(order.due_on)}</span>}
        {order.delivered_on && <span className="text-sm text-muted-foreground">Delivered {day(order.delivered_on)}</span>}
      </div>
    </div>
  );
}

/** One quote on the lead page: its lines and sums, and what can be done with it now. */
export function QuoteCard({ quote, phone, cards }: { quote: QuoteView; phone: boolean; cards: boolean }) {
  const [pending, run] = useAction();
  const [sent, setSent] = useState<Sent | null>(null);
  const live = quote.status === "sent" || quote.status === "viewed";
  const send = () => run(async () => {
    const result = await api<Sent>(`/api/quotes/${quote.id}/send`, "POST");
    setSent(result);
    if (result.whatsapp) window.open(result.whatsapp, "_blank", "noopener");
    else await copyText(result.text);
    return result.whatsapp ? "WhatsApp opened with the message" : "No phone number, so the message was copied";
  });
  const decide = (action: "accept" | "decline") => run(async () => {
    await api(`/api/quotes/${quote.id}`, "PATCH", { action });
    return action === "accept" ? "Accepted. The order is on the Orders board" : "Marked as declined";
  });
  return (
    <article className="sheet p-5" aria-label={`Quote of ${money(quote.total)}, ${QUOTE_LABEL[quote.status]}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="figure text-4xl">{money(quote.total)}</p>
        <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${TONE[quote.status]}`}>{QUOTE_LABEL[quote.status]}</span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {quote.status === "draft" ? "Not sent yet." : quote.decided_at ? `${QUOTE_LABEL[quote.status]} ${ago(quote.decided_at)}.` : quote.viewed_at ? `Opened ${ago(quote.viewed_at)}.` : quote.sent_at ? `Sent ${ago(quote.sent_at)}.` : ""}{" "}
        {live && `Valid until ${day(quote.valid_until)}.`}{quote.needed_by && ` Needed by ${day(quote.needed_by)}.`}
      </p>
      <table className="mt-4 w-full text-sm tabular-nums">
        <caption className="sr-only">Lines</caption>
        <thead className="sr-only"><tr><th>Item</th><th>Quantity and price</th><th>Amount</th></tr></thead>
        <tbody className="divide-y">
          {quote.items.map((i) => <tr key={i.id}><td className="py-1.5 pr-3">{i.description}</td><td className="py-1.5 text-right whitespace-nowrap text-muted-foreground">{i.qty} × {money(i.unit_price)}</td><td className="w-24 py-1.5 text-right">{money(i.line_total)}</td></tr>)}
          {quote.discount > 0 && <tr><td className="py-1.5" colSpan={2}>Discount</td><td className="py-1.5 text-right">&minus;{money(quote.discount)}</td></tr>}
        </tbody>
      </table>
      {quote.notes && <p className="mt-3 text-sm">{quote.notes}</p>}
      <p className="mt-3 text-sm">Advance {quote.advance_pct}%: <strong>{money(quote.advance)}</strong></p>

      {quote.order ? (
        <div className="mt-5 border-t pt-4"><h3 className="mb-3 text-lg">Order</h3><OrderControls order={quote.order} advance={quote.advance} /></div>
      ) : (
        <div className="mt-5 flex flex-wrap gap-2">
          {(quote.status === "draft" || live) && <Button disabled={pending} onClick={send}><MessageCircle /> {quote.status === "draft" ? (phone ? "Send on WhatsApp" : "Mark sent and copy") : "Send again"}</Button>}
          {live && <Button variant="outline" disabled={pending} onClick={() => decide("accept")}>Customer said yes</Button>}
          {live && <Button variant="ghost" disabled={pending} onClick={() => decide("decline")}>Said no</Button>}
          {live && cards && !quote.payment_link_url && <Button variant="ghost" disabled={pending} onClick={() => run(async () => { await api(`/api/quotes/${quote.id}/payment-link`, "POST"); return "Card payment link added to the quote page"; })}><CreditCard /> Add card payment</Button>}
          {quote.status === "draft" && <Button variant="ghost" disabled={pending} onClick={() => run(async () => { await api(`/api/quotes/${quote.id}`, "DELETE"); return "Draft deleted"; })}><Trash2 /> Delete draft</Button>}
        </div>
      )}
      {sent && (
        <div className="mt-4 grid gap-2 rounded-lg bg-accent p-3 text-sm text-accent-foreground">
          <p className="wrap-anywhere">{sent.text}</p>
          <Button variant="outline" size="sm" className="justify-self-start bg-white" onClick={async () => { if (await copyText(sent.text)) toast.success("Copied"); }}><Copy /> Copy message</Button>
        </div>
      )}
    </article>
  );
}
