"use client";

import { useRouter } from "next/navigation";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";

/** Keyless demo: plays the recorded webhook, as if a customer had just written to the shop's number. */
export function WhatsAppSample() {
  const router = useRouter();
  const [pending, run] = useAction();
  return (
    <Button variant="outline" disabled={pending} onClick={() => run(async () => {
      const result = await api<{ added: number; leads: number; lead_ids: string[] }>("/api/demo/whatsapp-sample", "POST");
      // The chat it brought, with a card on Today as well.
      if (result.lead_ids[0]) router.push(`/leads/${result.lead_ids[0]}#chat`);
      return result.added === 0 ? "That message is already here" : "A new customer wrote to your WhatsApp number. Their card is on Today too";
    })}>{pending ? "Receiving…" : "Play a sample WhatsApp message"}</Button>
  );
}
