import { demoBusinessStore, demoStore } from "@/lib/data/demo";
import sample from "@/lib/data/samples/whatsapp-webhook.json";
import { handleWhatsApp, SAMPLE_NUMBER_ID, type ShopFinder } from "./whatsapp-webhook";

/** The keyless demo's shop answers to the sample number only. */
export const demoFinder: ShopFinder = async (numberId) => {
  if (numberId !== SAMPLE_NUMBER_ID) return null;
  const store = demoStore();
  return { business: store.business, db: demoBusinessStore(store).db(store.business.id) };
};

/** The recorded webhook, moved so its last message arrived two minutes ago. Each message keeps Meta's id, so playing it twice saves it once. */
export function sampleWebhook(now = new Date()) {
  const copy = structuredClone(sample);
  const stamps = copy.entry.flatMap((e) => e.changes.flatMap((c) => ("messages" in c.value ? c.value.messages : []))).map((m) => m as { timestamp: string });
  const last = Math.max(...stamps.map((m) => Number(m.timestamp)));
  const shift = Math.floor(now.getTime() / 1000) - 120 - last;
  for (const m of stamps) m.timestamp = String(Number(m.timestamp) + shift);
  return copy;
}

export const playSample = (now = new Date(), find: ShopFinder = demoFinder) => handleWhatsApp(sampleWebhook(now), find);
