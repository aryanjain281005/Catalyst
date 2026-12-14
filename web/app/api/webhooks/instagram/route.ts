import { NextResponse } from "next/server";
import { challengeFor, isFromMeta, readMessages, webhookSettings } from "@/lib/services/instagram-webhook";

const off = () => NextResponse.json({ error: "Not found." }, { status: 404 });

/** Meta's check that this address is ours. */
export async function GET(request: Request) {
  const settings = webhookSettings();
  if (!settings) return off();
  const challenge = challengeFor(new URL(request.url).searchParams, settings.token);
  return challenge === null ? NextResponse.json({ error: "Not allowed." }, { status: 403 }) : new Response(challenge, { headers: { "content-type": "text/plain" } });
}

/**
 * A stub: it proves who sent the messages and reads them, but saves nothing yet.
 * Turning them into leads needs a connected account for each shop, see docs/INSTAGRAM.md.
 */
export async function POST(request: Request) {
  const settings = webhookSettings();
  if (!settings) return off();
  const body = await request.text();
  if (!isFromMeta(body, request.headers.get("x-hub-signature-256"), settings.secret)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  let messages;
  try { messages = readMessages(JSON.parse(body)); } catch { messages = null; }
  if (!messages) return NextResponse.json({ error: "Not an Instagram message." }, { status: 400 });
  return NextResponse.json({ read: messages.length, saved: 0 });
}
