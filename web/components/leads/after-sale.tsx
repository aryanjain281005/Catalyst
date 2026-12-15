"use client";

import { Copy, Plus, Star, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { copyText } from "@/components/app/copy-buttons";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client-api";
import type { Order, ReviewRequest } from "@/lib/data/types";
import { ago, day, money } from "@/lib/format";

type Props = {
  leadId: string; marketingOk: boolean; block: string | null;
  group: { name: string; means: string } | null; orders: Order[]; spend: number;
  reviews: ReviewRequest[]; referral: { enquiries: number; orders: number; rupees: number; leads: { id: string; name: string }[] };
  referrer: { id: string; name: string } | null; hasCode: boolean;
  occasions: { id: string; name: string; date: string; recurring: boolean; next: string | null; inDays: number | null }[];
};

/** What happens after a sale: reviews, referrals, dates to remember and whether reminders may go out. */
export function AfterSale(p: Props) {
  const [pending, run] = useAction();
  const [adding, setAdding] = useState(false);
  const id = useId();
  const delivered = p.orders.filter((o) => o.status === "delivered");
  return (
    <section aria-labelledby="after-sale" className="sheet grid gap-6 p-5 sm:p-6">
      <div>
        <h2 id="after-sale">After the sale</h2>
        <p className="mt-1 text-muted-foreground">
          {p.orders.length === 0 ? "No order yet." : <>{p.orders.length} {p.orders.length === 1 ? "order" : "orders"}, {money(p.spend)} in all{p.group && <>. <strong className="text-foreground">{p.group.name}</strong>: {p.group.means.toLowerCase()}</>}.</>}
          {p.referrer && <> Sent by <a href={`/leads/${p.referrer.id}`} className="font-semibold text-primary underline-offset-4 hover:underline">{p.referrer.name}</a>.</>}
        </p>
      </div>

      <label className="flex items-start gap-3">
        <input type="checkbox" checked={p.marketingOk} disabled={pending} className="mt-1 size-4 shrink-0 accent-primary" onChange={(e) => run(async () => {
          await api(`/api/leads/${p.leadId}`, "PATCH", { marketing_ok: e.target.checked });
          return e.target.checked ? "Noted: they agreed to offers and reminders" : "Noted: no offers or reminders";
        })} />
        <span>Agreed to offers and reminders<span className="block text-sm text-muted-foreground">{p.block ? `${p.block}, so Today won't suggest reorder or occasion messages for them.` : "Today may suggest a reorder or occasion message when it's time."}</span></span>
      </label>

      {delivered.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-lg">Reviews</h3>
          <ul className="grid gap-2">
            {delivered.map((o) => {
              const r = p.reviews.find((x) => x.order_id === o.id);
              return (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{money(o.total)} order, delivered {o.delivered_on ? day(o.delivered_on) : ""}: {r ? (r.said_done_at ? <strong>reviewed</strong> : `asked ${ago(r.asked_at)}`) : "not asked yet"}</span>
                  {!r && <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(async () => { await api(`/api/orders/${o.id}/review`, "POST"); return "Noted that you asked"; })}>I asked</Button>}
                  {r && !r.said_done_at && <Button size="sm" variant="outline" disabled={pending} onClick={() => run(async () => { await api(`/api/reviews/${r.id}`, "PATCH"); return "Marked as reviewed"; })}><Star /> They reviewed</Button>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="grid gap-2">
        <h3 className="text-lg">Referrals</h3>
        <p className="text-sm">
          {p.referral.enquiries === 0 ? "Their link hasn't brought anyone yet." : <>Brought {p.referral.enquiries} {p.referral.enquiries === 1 ? "enquiry" : "enquiries"}, {p.referral.orders} {p.referral.orders === 1 ? "order" : "orders"}, {money(p.referral.rupees)}: {p.referral.leads.map((l, i) => <span key={l.id}>{i > 0 && ", "}<a href={`/leads/${l.id}`} className="font-semibold text-primary underline-offset-4 hover:underline">{l.name}</a></span>)}.</>}
        </p>
        <Button size="sm" variant="outline" className="justify-self-start" disabled={pending} onClick={() => run(async () => {
          const { link } = await api<{ link: string }>(`/api/leads/${p.leadId}/referral`, "POST");
          return (await copyText(link)) ? "Their referral link is copied" : link;
        })}><Copy /> {p.hasCode ? "Copy their referral link" : "Make their referral link"}</Button>
        <p className="text-sm text-muted-foreground">Enquiries through it are credited to them. Review requests from Today include it.</p>
      </div>

      <div className="grid gap-2">
        <h3 className="text-lg">Dates to remember</h3>
        {p.occasions.length === 0 && <p className="text-sm text-muted-foreground">None yet. Birthdays and anniversaries from the chat land here when you accept them.</p>}
        <ul className="grid gap-1.5">
          {p.occasions.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{o.name}, {o.recurring ? `every ${new Date(o.date).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" })}` : day(o.date)}{o.inDays !== null && o.inDays <= 60 && <span className="text-muted-foreground"> ({o.inDays === 0 ? "today" : o.inDays === 1 ? "tomorrow" : `in ${o.inDays} days`})</span>}{o.inDays === null && <span className="text-muted-foreground"> (passed)</span>}</span>
              <Button size="icon" variant="ghost" aria-label={`Remove ${o.name}`} disabled={pending} onClick={() => run(async () => { await api(`/api/occasions/${o.id}`, "DELETE"); return "Removed"; })}><Trash2 /></Button>
            </li>
          ))}
        </ul>
        {adding ? (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(async () => {
              await api(`/api/leads/${p.leadId}/occasions`, "POST", { name: f.get("name"), date: f.get("date"), recurring: f.get("recurring") === "on" });
              setAdding(false);
              return "Saved";
            });
          }}>
            <div className="grid gap-1"><Label htmlFor={`${id}n`} className="text-sm">What</Label><Input id={`${id}n`} name="name" required maxLength={160} placeholder="Daughter's birthday" /></div>
            <div className="grid gap-1"><Label htmlFor={`${id}d`} className="text-sm">Day</Label><Input id={`${id}d`} name="date" type="date" required /></div>
            <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" name="recurring" defaultChecked className="size-4 accent-primary" /> Every year</label>
            <Button type="submit" size="sm" disabled={pending}>Save</Button>
          </form>
        ) : <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setAdding(true)}><Plus /> Add a date</Button>}
      </div>
    </section>
  );
}
