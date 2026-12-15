"use client";

import { Check, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { copyText } from "@/components/app/copy-buttons";
import { useAction } from "@/components/app/use-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/client-api";

/** What a card lets the owner do next. Its title, evidence and rupees are drawn by the page. */
export function CardActions({ id, send, link }: { id: string; send: boolean; link: { href: string; label: string } | null }) {
  const [pending, run] = useAction();
  const snoozeId = useId();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {send && (
        <Button disabled={pending} onClick={() => run(async () => {
          const message = await api<{ text: string; whatsapp: string | null }>(`/api/actions/${id}/send`, "POST");
          if (message.whatsapp) window.open(message.whatsapp, "_blank", "noopener");
          else await copyText(message.text);
          return message.whatsapp ? "WhatsApp opened with the message. Marked done" : "Message copied. Marked done";
        })}><MessageCircle /> Send on WhatsApp</Button>
      )}
      {link && <Link href={link.href} className={buttonVariants({ variant: send ? "outline" : "default" })}>{link.label}</Link>}
      <Button variant="ghost" disabled={pending} onClick={() => run(async () => { await api(`/api/actions/${id}`, "PATCH", { action: "done" }); return "Marked done"; })}><Check /> Done</Button>
      <label htmlFor={snoozeId} className="sr-only">Snooze until</label>
      <NativeSelect id={snoozeId} value="" disabled={pending} className="w-auto" onChange={(e) => {
        const days = Number(e.target.value);
        if (days) run(async () => { await api(`/api/actions/${id}`, "PATCH", { action: "snooze", days }); return days === 1 ? "Back tomorrow morning" : `Back in ${days} days`; });
      }}>
        <option value="">Snooze</option>
        <option value="1">Until tomorrow</option>
        <option value="3">For 3 days</option>
        <option value="7">For a week</option>
      </NativeSelect>
    </div>
  );
}
