import { NextResponse } from "next/server";
import { z } from "zod";
import { allowQuoteAnswer } from "@/lib/limits";
import { decideByToken } from "@/lib/public-quote";

const schema = z.object({ accept: z.boolean() });

/** A customer accepts or declines a quote. No sign-in: the link's token is the key. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    if (!allowQuoteAnswer(ip)) return NextResponse.json({ error: "Too many tries. Please wait a few minutes." }, { status: 429 });
    const { accept } = schema.parse(await request.json());
    const status = await decideByToken((await params).token, accept);
    if (!status) return NextResponse.json({ error: "This quote doesn't exist." }, { status: 404 });
    return NextResponse.json({ status });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) return NextResponse.json({ error: "The request was not valid." }, { status: 400 });
    console.error(error);
    return NextResponse.json({ error: "Your answer wasn't saved. Please try again." }, { status: 500 });
  }
}
