import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Calendar } from "@/components/calendar/calendar";
import { SendDue } from "@/components/followups/send-due";
import { requireContext } from "@/lib/context";
import { PLATFORMS, type Platform } from "@/lib/data/types";
import { day, label } from "@/lib/format";
import { bestTime, countDuePosts, listPosts, listUnscheduled } from "@/lib/services/posts";
import { addDays, indiaDay } from "@/lib/time";

export const metadata: Metadata = { title: "Calendar" };

const monthName = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "long", year: "numeric" });
/** As in an input, such as 19:30. */
const clockTime = ({ hour, minute }: { hour: number; minute: number }) => [hour, minute].map((n) => String(n).padStart(2, "0")).join(":");
/** The Monday on or before a day. */
const monday = (d: string) => addDays(d, -((new Date(d).getUTCDay() + 6) % 7));

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const { db, business } = await requireContext();
  const params = await searchParams;
  const now = new Date();
  const today = indiaDay(now);
  const view = params.view === "week" ? "week" : "month";
  const asked = typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date) && !Number.isNaN(Date.parse(params.date)) ? params.date : today;
  const month = asked.slice(0, 7);
  const first = view === "week" ? monday(asked) : monday(`${month}-01`);
  const nextMonth = addDays(`${month}-28`, 5).slice(0, 7);
  const weeks = view === "week" ? 1 : Math.ceil((Date.parse(`${nextMonth}-01`) - Date.parse(first)) / (7 * 86_400_000));
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));
  const [posts, unscheduled, due, history] = await Promise.all([listPosts(db, days[0], days.at(-1)!), listUnscheduled(db), countDuePosts(db, now), db.list("social_posts", { in: { status: ["posted", "posted_mock"] } })]);
  const best = new Map(PLATFORMS.map((p) => [p, bestTime(p, history)]));
  const previous = view === "week" ? addDays(first, -7) : `${addDays(`${month}-01`, -1).slice(0, 7)}-01`;
  const next = view === "week" ? addDays(first, 7) : `${nextMonth}-01`;
  const href = (date: string, v = view) => `/calendar?view=${v}&date=${date}`;
  const arrow = "flex size-10 items-center justify-center rounded-lg border border-input bg-card outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="grid grid-cols-1 gap-6">
      <SendDue due={due} path="/api/posts/run-due" noun="post" />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>{view === "week" ? `${day(days[0])} to ${day(days[6])}` : monthName.format(new Date(`${month}-01`))}</h1>
          <p className="mt-2 text-muted-foreground"><span className="hidden md:inline">Drag a post to another day, or open it to edit.</span><span className="md:hidden">Open a post to edit it or change its time.</span> Dashed posts are drafts. When a post is due, copy it and mark it as posted.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={href(previous)} aria-label={`Previous ${view}`} className={arrow}><ChevronLeft className="size-4" /></Link>
          <Link href={href(today)} className="flex h-10 items-center rounded-lg border border-input bg-card px-3 text-sm font-medium hover:bg-muted">Today</Link>
          <Link href={href(next)} aria-label={`Next ${view}`} className={arrow}><ChevronRight className="size-4" /></Link>
          <div role="group" aria-label="View" className="ml-auto flex rounded-lg bg-secondary p-1 sm:ml-2">
            {(["month", "week"] as const).map((v) => (
              <Link key={v} href={href(asked, v)} aria-current={view === v ? "true" : undefined} className="flex h-8 items-center rounded-md px-3 text-sm font-medium transition-colors aria-[current]:bg-key aria-[current]:text-white">{label(v)}</Link>
            ))}
          </div>
        </div>
      </header>
      <Calendar posts={posts} unscheduled={unscheduled} times={Object.fromEntries([...best].map(([p, t]) => [p, clockTime(t)])) as Record<Platform, string>} days={days} today={today} month={month} view={view} name={business.name} />
      <section aria-labelledby="times">
        <h2 id="times">When to post</h2>
        <ul className="mt-3 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
          {PLATFORMS.map((p) => {
            const { hour, minute, reason } = best.get(p)!;
            return <li key={p} className="text-sm"><p className="font-medium">{label(p)}, {hour % 12 || 12}{minute ? `:${minute}` : ""} {hour < 12 ? "am" : "pm"}</p><p className="text-muted-foreground">{reason}</p></li>;
          })}
        </ul>
      </section>
    </div>
  );
}
