"use client";

import { Bell, BellOff } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, messageOf } from "@/lib/client-api";

const bytes = (base64: string) => Uint8Array.from(atob(`${base64}${"=".repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

type State = "checking" | "unsupported" | "blocked" | "off" | "on";

/** Asks this browser for the 8:30 reminder. Shown only when the site has push set up. */
export function PushButton({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("checking");
  const [pending, start] = useTransition();
  useEffect(() => {
    let live = true;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported" as const;
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      if (await registration.pushManager.getSubscription()) return "on" as const;
      return Notification.permission === "denied" ? "blocked" as const : "off" as const;
    })().catch(() => "unsupported" as const).then((s) => live && setState(s));
    return () => { live = false; };
  }, []);

  const turnOn = () => start(async () => {
    try {
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
      await api("/api/push-subscriptions", "POST", sub.toJSON());
      setState("on");
      toast.success("You'll get Today's top three at 8:30 each morning");
    } catch (error) {
      setState(Notification.permission === "denied" ? "blocked" : "off");
      toast.error(Notification.permission === "denied" ? "Notifications are blocked for this site in your browser settings." : messageOf(error));
    }
  });
  const turnOff = () => start(async () => {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) {
      await api("/api/push-subscriptions", "DELETE", { endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    setState("off");
    toast.success("Morning reminders are off on this device");
  });

  if (state === "checking" || state === "unsupported") return null;
  if (state === "blocked") return <p className="text-sm text-muted-foreground">Notifications are blocked for this site. Allow them in the browser to get the morning reminder.</p>;
  return state === "on"
    ? <Button variant="ghost" disabled={pending} onClick={turnOff}><BellOff /> Stop the morning reminder</Button>
    : <Button variant="outline" disabled={pending} onClick={turnOn}><Bell /> Remind me at 8:30 each morning</Button>;
}
