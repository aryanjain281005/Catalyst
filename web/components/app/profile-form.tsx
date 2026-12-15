"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveProfile } from "@/app/onboarding/actions";
import { ColourList } from "./colour-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { LANGUAGES, type Business, type Language } from "@/lib/data/types";
import { label } from "@/lib/format";

type Values = {
  name: string; website: string; city: string; audience: string; tone: string; voice_examples: string; language: Language; brand_colours: string[]; keep_chat_text: boolean; upi_id: string; review_url: string; whatsapp_number_id: string;
  products: { id?: string; name: string; price: string; unit: string }[];
};
type TextField = Exclude<keyof Values, "products" | "language" | "brand_colours" | "keep_chat_text">;
const EMPTY_PRODUCT = { name: "", price: "", unit: "" };

export function ProfileForm({ business, next, submitLabel }: { business?: Business; next?: string; submitLabel: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [values, setValues] = useState<Values>({
    name: business?.name ?? "", website: business?.website ?? "", city: business?.city ?? "",
    audience: business?.audience ?? "", tone: business?.tone ?? "", voice_examples: business?.voice_examples ?? "", language: business?.language ?? "english", brand_colours: business?.brand_colours ?? [], keep_chat_text: business?.keep_chat_text ?? false, upi_id: business?.upi_id ?? "", review_url: business?.review_url ?? "", whatsapp_number_id: business?.whatsapp_number_id ?? "",
    products: business?.products.map((p) => ({ ...p, price: String(p.price) })) ?? [EMPTY_PRODUCT],
  });
  const set = (patch: Partial<Values>) => setValues((v) => ({ ...v, ...patch }));
  const setProduct = (i: number, patch: Partial<Values["products"][number]>) =>
    set({ products: values.products.map((p, n) => (n === i ? { ...p, ...patch } : p)) });

  const field = (name: TextField) => ({
    id: name, name, value: values[name],
    "aria-invalid": name in errors || undefined,
    "aria-describedby": name in errors ? `${name}-error` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [name]: e.target.value }),
  });
  const error = (path: string) =>
    errors[path] && <p id={`${path}-error`} className="text-sm text-destructive">{errors[path]}</p>;
  const productErrors = [...new Set(Object.entries(errors).filter(([k]) => k.startsWith("products")).map(([, v]) => v))];

  return (
    <form
      noValidate
      className="grid gap-7 sheet p-6 lg:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await saveProfile({
            ...values,
            products: values.products.map((p) => ({ ...p, price: p.price.trim() === "" ? NaN : p.price })),
          });
          if (!result.ok) {
            setErrors(result.errors);
            toast.error("Some answers need fixing before we can save.");
            return;
          }
          setErrors({});
          toast.success("Business profile saved");
          if (next) router.push(next);
        });
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor="name">Business name</Label>
          <Input {...field("name")} autoComplete="organization" />
          {error("name")}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="city">City</Label>
          <Input {...field("city")} />
          {error("city")}
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="website">Website <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input {...field("website")} type="url" placeholder="https://" />
        {error("website")}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="upi_id">UPI ID <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input {...field("upi_id")} placeholder="yourshop@okbank" autoComplete="off" spellCheck={false} className="sm:w-80" aria-describedby={"upi_id" in errors ? "upi_id-error" : "upi-help"} />
        <p id="upi-help" className="text-sm text-muted-foreground">Quote pages show a button and a QR code to pay the advance to it. You confirm each payment yourself.</p>
        {error("upi_id")}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="review_url">Review link <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input {...field("review_url")} type="url" placeholder="https://g.page/r/…/review" autoComplete="off" spellCheck={false} aria-describedby={"review_url" in errors ? "review_url-error" : "review-help"} />
        <p id="review-help" className="text-sm text-muted-foreground">Your Google review link, or any page where customers can leave a review. Review requests after delivery include it.</p>
        {error("review_url")}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="whatsapp_number_id">WhatsApp phone number ID <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input {...field("whatsapp_number_id")} inputMode="numeric" placeholder="106540352242922" autoComplete="off" spellCheck={false} className="sm:w-80" aria-describedby={"whatsapp_number_id" in errors ? "whatsapp_number_id-error" : "whatsapp-help"} />
        <p id="whatsapp-help" className="text-sm text-muted-foreground">From WhatsApp Manager, once your number is connected to the Cloud API. Messages customers send to it then arrive here by themselves. You keep replying from the WhatsApp Business app.</p>
        {error("whatsapp_number_id")}
      </div>

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">What you sell</legend>
        {values.products.map((product, i) => (
          <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_8rem_9rem_auto]">
            <Input aria-label={`Product ${i + 1} name`} placeholder="Product" value={product.name}
              aria-invalid={`products.${i}.name` in errors || undefined} onChange={(e) => setProduct(i, { name: e.target.value })} />
            <Input aria-label={`Product ${i + 1} price in rupees`} placeholder="Price in ₹" inputMode="decimal" value={product.price} className="max-sm:col-start-1"
              aria-invalid={`products.${i}.price` in errors || undefined} onChange={(e) => setProduct(i, { price: e.target.value })} />
            <Input aria-label={`Product ${i + 1} unit`} placeholder="per print" value={product.unit} className="max-sm:col-start-1"
              onChange={(e) => setProduct(i, { unit: e.target.value })} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove product ${i + 1}`} disabled={values.products.length === 1}
              className="size-10 max-sm:col-start-2 max-sm:row-start-1" onClick={() => set({ products: values.products.filter((_, n) => n !== i) })}>
              <X />
            </Button>
          </div>
        ))}
        {productErrors.map((message) => <p key={message} className="text-sm text-destructive">{message}</p>)}
        <Button type="button" variant="outline" className="justify-self-start" onClick={() => set({ products: [...values.products, EMPTY_PRODUCT] })}>
          <Plus /> Add product
        </Button>
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor="audience">Who buys from you</Label>
        <Textarea {...field("audience")} rows={3} />
        {error("audience")}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="language">Language you write to customers in</Label>
        <NativeSelect id="language" name="language" value={values.language} className="w-full sm:w-64" aria-describedby="language-help"
          onChange={(e) => set({ language: e.target.value as Language })}>
          {LANGUAGES.map((l) => <option key={l} value={l}>{label(l)}</option>)}
        </NativeSelect>
        <p id="language-help" className="text-sm text-muted-foreground">The AI writes follow-ups, posts and campaigns in it. Hinglish is Hindi in English letters. You can pick another language for a single lead.</p>
        {error("language")}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="tone">How your brand sounds</Label>
        <Textarea {...field("tone")} rows={2} placeholder="Friendly and plain. Short sentences." />
        {error("tone")}
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Brand colours <span className="font-normal text-muted-foreground">(optional)</span></legend>
        <ColourList colours={values.brand_colours} onChange={(brand_colours) => set({ brand_colours })} />
        <p className="text-sm text-muted-foreground">Poster briefs use only these.</p>
        {error("brand_colours")}
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor="voice_examples">
          Lines you&rsquo;ve written before <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea {...field("voice_examples")} rows={3} />
        <p className="text-sm text-muted-foreground">Paste a few captions or messages. The AI matches their style.</p>
        {error("voice_examples")}
      </div>
      <div className="grid gap-1">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={values.keep_chat_text} onChange={(e) => set({ keep_chat_text: e.target.checked })} aria-describedby="keep-chat-help" className="size-4 accent-primary" />
          Keep the original text of imported chats
        </label>
        <p id="keep-chat-help" className="text-sm text-muted-foreground">Off by default. We then remove phone numbers, emails and UPI IDs from chats before saving them. The AI never sees these details either way.</p>
      </div>
      <Button type="submit" disabled={pending} className="justify-self-start px-5">{pending ? "Saving…" : submitLabel}</Button>
    </form>
  );
}
