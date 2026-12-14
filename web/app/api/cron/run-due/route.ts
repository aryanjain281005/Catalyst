import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { dueBusinesses } from "@/lib/data/supabase";
import { isDemoMode } from "@/lib/env";
import { runAllDue } from "@/lib/services/scheduler";
import { serviceClient } from "@/lib/supabase/service";

export const maxDuration = 60;

const matches = (given: string, expected: string) => {
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Called every minute by the database, so messages go out with no browser open. See supabase/schemas/07_jobs.sql. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (isDemoMode() || !secret || !matches(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  try {
    const now = new Date();
    return NextResponse.json(await runAllDue(await dueBusinesses(serviceClient(), now), now));
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "The scheduled work could not run." }, { status: 500 });
  }
}
