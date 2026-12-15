import { NextResponse } from "next/server";
import { businessByWhatsAppNumber } from "@/lib/data/supabase";
import { isDemoMode } from "@/lib/env";
import { serviceClient } from "@/lib/supabase/service";
import { demoFinder } from "@/lib/services/whatsapp-demo";
import { challengeFor, handleWhatsApp, isFromMeta, whatsappSettings } from "@/lib/services/whatsapp-webhook";

const off = () => NextResponse.json({ error: "Not found." }, { status: 404 });

/** Meta's check that this address is ours. */
export async function GET(request: Request) {
  const settings = whatsappSettings();
  if (!settings) return off();
  const challenge = challengeFor(new URL(request.url).searchParams, settings.token);
  return challenge === null ? NextResponse.json({ error: "Not allowed." }, { status: 403 }) : new Response(challenge, { headers: { "content-type": "text/plain" } });
}

/** Messages sent to a shop's number, and the replies its owner sent from the WhatsApp Business app. Saves them; never sends. */
export async function POST(request: Request) {
  const settings = whatsappSettings();
  if (!settings) return off();
  const body = await request.text();
  if (!isFromMeta(body, request.headers.get("x-hub-signature-256"), settings.secret)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return NextResponse.json({ error: "Not JSON." }, { status: 400 }); }
  const find = isDemoMode() ? demoFinder : (id: string) => businessByWhatsAppNumber(serviceClient(), id);
  try {
    const result = await handleWhatsApp(parsed, find);
    // Meta needs only the 200. The ids stay inside.
    return result ? NextResponse.json({ ...result, lead_ids: undefined }) : NextResponse.json({ error: "Not a WhatsApp webhook." }, { status: 400 });
  } catch (error) {
    console.error(error);
    // Meta tries again, and a message it already delivered is saved once.
    return NextResponse.json({ error: "Could not save the messages." }, { status: 500 });
  }
}
