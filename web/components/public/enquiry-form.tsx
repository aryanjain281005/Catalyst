"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf } from "@/lib/client-api";
import type { Product } from "@/lib/data/types";
import { money } from "@/lib/format";

type Props = { slug: string; code?: string; referral?: string; shop: string; products: Product[]; today: string; found: Record<string, string>; buyers: { value: string; text: string }[]; other: string };

export function EnquiryForm({ slug, code, referral, shop, products, today, found, buyers, other }: Props) {
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [product, setProduct] = useState("");
  const [pending, start] = useTransition();
  const chosen = products.find((p) => p.name === product);
  if (sent) {
    return (
      <div role="status" className="py-10">
        <h2 className="text-5xl leading-[0.9]">Thanks, {sent}. {shop} has it</h2>
        <p className="mt-4 text-lg">They&rsquo;ll reply to the phone number or email you gave.</p>
        <Button variant="outline" className="mt-6" onClick={() => { setSent(""); setProduct(""); }}>Send another</Button>
      </div>
    );
  }
  const big = "h-12 w-full text-base";
  return (
    <form className="grid gap-5" onSubmit={(e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.currentTarget));
      start(async () => {
        setError("");
        try {
          await api("/api/public/leads", "POST", { ...values, slug, code, ref: referral, marketing_ok: values.marketing_ok === "on" });
          setSent(String(values.name).trim().split(" ")[0]);
          window.scrollTo({ top: 0 });
        } catch (e) {
          setError(messageOf(e));
        }
      });
    }}>
      <div className="grid gap-2">
        <Label htmlFor="q-product">What do you want?</Label>
        <NativeSelect id="q-product" name="product" required value={product} onChange={(e) => setProduct(e.target.value)} className={big}>
          <option value="" disabled>Choose one</option>
          {products.map((p) => <option key={p.name} value={p.name}>{p.name}, {money(p.price)}{p.unit ? ` per ${p.unit}` : ""}</option>)}
          <option value={other}>{other}</option>
        </NativeSelect>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="q-quantity">How many{chosen?.unit ? ` (1 is one ${chosen.unit})` : ""}?</Label>
          <Input id="q-quantity" name="quantity" type="number" inputMode="numeric" min={1} max={100000} step={1} className={big} />
        </div>
        <div className="grid gap-2"><Label htmlFor="q-needed">Needed by</Label><Input id="q-needed" name="needed_by" type="date" min={today} className={big} /></div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="q-details">{product === other ? "Tell us what it is" : "Anything else?"}</Label>
        <Textarea id="q-details" name="details" rows={3} maxLength={500} required={product === other} className="text-base" />
      </div>
      <div className="grid gap-2"><Label htmlFor="q-name">Your name</Label><Input id="q-name" name="name" required maxLength={160} autoComplete="name" className={big} /></div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2"><Label htmlFor="q-phone">Phone or WhatsApp</Label><Input id="q-phone" name="phone" type="tel" autoComplete="tel" className={big} /></div>
        <div className="grid gap-2"><Label htmlFor="q-email">Or email</Label><Input id="q-email" name="email" type="email" autoComplete="email" className={big} /></div>
        <div className="grid gap-2">
          <Label htmlFor="q-buyer">Who is it for?</Label>
          <NativeSelect id="q-buyer" name="buyer_type" defaultValue="" className={big}><option value="">Prefer not to say</option>{buyers.map((b) => <option key={b.value} value={b.value}>{b.text}</option>)}</NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="q-found">How did you find us?</Label>
          <NativeSelect id="q-found" name="found" required defaultValue="" className={big}><option value="" disabled>Choose one</option>{Object.entries(found).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</NativeSelect>
        </div>
      </div>
      <label className="flex items-start gap-3 text-base">
        <input type="checkbox" name="marketing_ok" className="mt-1 size-5 shrink-0 accent-primary" />
        <span>{shop} may send me offers and reminders on WhatsApp. <span className="text-muted-foreground">Optional. You can say stop at any time.</span></span>
      </label>
      <div className="absolute -left-[999rem]" aria-hidden><label>Leave this empty<input name="fax_number" tabIndex={-1} autoComplete="off" /></label></div>
      {error && <p role="alert" className="font-medium text-destructive">{error}</p>}
      <Button type="submit" size="lg" disabled={pending} className="h-14 text-lg font-bold">{pending ? "Sending…" : "Send enquiry"}</Button>
      <p className="text-sm text-muted-foreground">Your details go to {shop} so they can answer you.</p>
    </form>
  );
}
