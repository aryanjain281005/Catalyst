import { after, NextResponse } from "next/server";
import { z } from "zod";
import { TooMany } from "@/lib/errors";
import { allowEnquiry } from "@/lib/limits";
import { publicShop } from "@/lib/public-shop";
import { enquirySchema, isSpam, takeEnquiry } from "@/lib/services/enquiry";
import { tryScoring } from "@/lib/services/leads";

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** Takes an enquiry from someone who isn't signed in. The reply never says whether we already knew them. */
export async function POST(request: Request) {
  try {
    const enquiry = enquirySchema.parse(await request.json());
    // Programs get the same answer as people, so they don't learn to leave the hidden field empty.
    if (isSpam(enquiry)) return NextResponse.json({ ok: true });
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    if (!allowEnquiry(ip)) return fail(429, "You've sent several enquiries already. Please wait ten minutes.");
    const shop = await publicShop(enquiry.slug);
    if (!shop) return fail(404, "This form is no longer open.");
    const { lead, isNew } = await takeEnquiry(shop.db, shop.business, enquiry);
    if (isNew) after(() => tryScoring(shop.db, [lead]));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return fail(400, error.issues[0].message);
    if (error instanceof SyntaxError) return fail(400, "The request was not valid JSON.");
    if (error instanceof TooMany) return fail(429, error.message);
    console.error(error);
    return fail(500, "Something went wrong and your enquiry was not sent. Please try again.");
  }
}
