"use client";

import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { api, messageOf } from "@/lib/client-api";
import type { Platform, SocialPost } from "@/lib/data/types";
import { day as shortDay, label } from "@/lib/format";
import { isPosted } from "@/lib/status";
import { fromIndiaInput, toIndiaInput } from "@/lib/time";
import { PLATFORM_INK, PlatformTag, POST_STATUS } from "./platform";
import { PostEditor } from "./post-editor";

/** Where a post goes when it has no day. */
const TRAY = "unscheduled";
type Props = { posts: SocialPost[]; unscheduled: SocialPost[]; /** The best time of day for each platform, such as 19:30. */ times: Record<Platform, string>; days: string[]; today: string; month: string; view: "month" | "week"; name: string };
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const localDay = (p: SocialPost) => toIndiaInput(p.scheduled_at!).slice(0, 10);
const localTime = (p: SocialPost) => {
  const [h, m] = toIndiaInput(p.scheduled_at!).slice(11).split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

export function Calendar({ posts: initial, unscheduled, times, days, today, month, view, name }: Props) {
  const router = useRouter();
  const [moved, setMoved] = useState<Record<string, string | null>>({});
  const [dragging, setDragging] = useState<SocialPost | null>(null);
  const [editing, setEditing] = useState<SocialPost | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }),
  );
  const all = [...initial, ...unscheduled].map((p) => (p.id in moved ? { ...p, scheduled_at: moved[p.id] } : p));
  const posts = all.filter((p) => p.scheduled_at).sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));
  const tray = all.filter((p) => !p.scheduled_at);
  const byDay = Map.groupBy(posts, localDay);

  /** Puts a post on a day and time, or takes it off the calendar when `to` is null. */
  const move = async (post: SocialPost, to: string | null, undo = false) => {
    const from = post.scheduled_at;
    if (to === from) return;
    setMoved((m) => ({ ...m, [post.id]: to }));
    try {
      await api(`/api/posts/${post.id}`, "PATCH", to ? { action: "move", scheduled_at: to } : { action: "unschedule" });
      const next = { ...post, scheduled_at: to };
      // Taking off an approved post makes it a draft again, and undo can't give the approval back.
      const final = undo || (!to && post.status !== "draft");
      toast.success(`${label(post.platform)} post moved to ${to ? shortDay(localDay(next)) : "unscheduled drafts"}`, final ? {} : { action: { label: "Undo", onClick: () => void move(next, from, true) } });
      router.refresh();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      // The refreshed page has the saved time; a failed move falls back to the old one.
      setTimeout(() => setMoved((m) => { const rest = { ...m }; if (rest[post.id] === to) delete rest[post.id]; return rest; }), 800);
    }
  };

  const list = (shown: string[]) => (
    <ol className="grid gap-5">
      {shown.map((d) => (
        <li key={d}>
          <h2 className="mb-2">{shortDay(d)}{d === today && ", today"}</h2>
          <ul className="grid gap-2">
            {byDay.get(d)!.map((p) => <li key={p.id}><button type="button" className="w-full rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setEditing(p)}><ChipBody post={p} full /></button></li>)}
          </ul>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <DndContext
        id="post-calendar"
        sensors={sensors}
        onDragStart={({ active }) => setDragging(all.find((p) => p.id === active.id) ?? null)}
        onDragCancel={() => setDragging(null)}
        onDragEnd={({ over }) => {
          if (dragging && over) void move(dragging, over.id === TRAY ? null : fromIndiaInput(`${over.id}T${dragging.scheduled_at ? toIndiaInput(dragging.scheduled_at).slice(11) : times[dragging.platform]}`));
          setDragging(null);
        }}
      >
        <div className="hidden md:block">
          <Tray>{tray.map((p) => <Chip key={p.id} post={p} full onOpen={() => setEditing(p)} />)}</Tray>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAYS.map((d) => <div key={d} className="px-2 pb-1 text-sm font-semibold">{d}</div>)}
            {days.map((d) => (
              <Day key={d} date={d} today={today} outside={view === "month" && !d.startsWith(month)} tall={view === "week"}>
                {(byDay.get(d) ?? []).map((p) => <Chip key={p.id} post={p} full={view === "week"} onOpen={() => setEditing(p)} />)}
              </Day>
            ))}
          </div>
        </div>
        <DragOverlay>{dragging && <ChipBody post={dragging} full={view === "week"} lifted />}</DragOverlay>
      </DndContext>

      <div className="md:hidden">
        {tray.length > 0 && (
          <section className="mb-6">
            <h2 className="mb-2">Unscheduled drafts</h2>
            <ul className="grid gap-2">{tray.map((p) => <li key={p.id}><button type="button" className="w-full rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setEditing(p)}><ChipBody post={p} full /></button></li>)}</ul>
          </section>
        )}
        {list(days.filter((d) => d >= today && byDay.has(d)))}
        {days.some((d) => d < today && byDay.has(d)) && (
          <details className="mt-6" open={!days.some((d) => d >= today && byDay.has(d))}>
            <summary className="py-2 font-semibold text-primary">Earlier posts</summary>
            <div className="mt-3">{list(days.filter((d) => d < today && byDay.has(d)).reverse())}</div>
          </details>
        )}
      </div>
      {posts.length === 0 && <p className="py-6 text-muted-foreground">No posts here yet. Generate some on the Content page, or launch a campaign.</p>}
      <PostEditor post={editing} name={name} onClose={() => setEditing(null)} />
    </>
  );
}

/** Drafts without a day. Drag one onto the calendar, or drop a planned post here to take it off. */
function Tray({ children }: { children: React.ReactNode[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: TRAY });
  return (
    <section ref={setNodeRef} aria-labelledby="tray" className={`mb-4 rounded-md p-3 transition-colors ${isOver ? "bg-accent ring-2 ring-overprint" : "bg-tint/60"}`}>
      <div className="flex flex-wrap items-baseline gap-x-3"><h2 id="tray" className="text-lg">Unscheduled drafts</h2><p className="text-sm text-muted-foreground">{children.length > 0 ? "Drag one onto a day. It gets the best time for its platform." : "Drop a post here to take it off the calendar."}</p></div>
      {children.length > 0 && <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">{children}</div>}
    </section>
  );
}

function Day({ date, today, outside, tall, children }: { date: string; today: string; outside: boolean; tall: boolean; children: React.ReactNode }) {
  const past = date < today;
  const { setNodeRef, isOver } = useDroppable({ id: date, disabled: past });
  return (
    <div ref={setNodeRef} className={`min-w-0 rounded-md p-1.5 transition-colors ${tall ? "min-h-96" : "min-h-28"} ${isOver ? "bg-accent ring-2 ring-overprint" : date === today ? "bg-yellow" : outside ? "bg-tint/50" : "bg-tint"}`}>
      <p className="mb-1 px-1 text-sm tabular-nums">
        <span className={`figure text-xl ${date === today ? "text-key" : outside || past ? "text-muted-foreground/70" : ""}`}>{Number(date.slice(8))}</span>
      </p>
      <div className="grid grid-cols-1 gap-1">{children}</div>
    </div>
  );
}

function Chip({ post, full, onOpen }: { post: SocialPost; full: boolean; onOpen: () => void }) {
  const locked = isPosted(post);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: post.id, disabled: locked });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-disabled={false}
      aria-label={`${label(post.platform)}, ${post.scheduled_at ? localTime(post) : "no time yet"}, ${post.status === "draft" ? "draft" : locked ? "posted" : post.status === "due" ? "due now" : "scheduled"}: ${post.caption}. Press Enter to open${locked ? "" : ", Space to pick up and move"}.`}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === "Enter" ? (e.preventDefault(), onOpen()) : listeners?.onKeyDown?.(e))}
      className={`rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring ${isDragging ? "opacity-30" : ""}`}
    >
      <ChipBody post={post} full={full} />
    </div>
  );
}

function ChipBody({ post, full, lifted = false }: { post: SocialPost; full: boolean; lifted?: boolean }) {
  const planned = post.status !== "draft" && !isPosted(post);
  const tone = planned ? `border-transparent ${PLATFORM_INK[post.platform]}` : post.status === "draft" ? "border-dashed border-foreground/60 bg-card" : "border-transparent bg-secondary";
  return (
    <div className={`overflow-hidden rounded-md border px-2 py-1.5 transition-transform duration-200 ease-(--ease) ${tone} ${lifted ? "rotate-3 shadow-[0_18px_40px_-12px_rgb(21_16_61/0.5)]" : "hover:-translate-y-0.5"}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-2">{planned ? <span className="text-xs font-bold">{label(post.platform)}</span> : <PlatformTag platform={post.platform} />}{post.scheduled_at && <span className="text-xs tabular-nums">{localTime(post)}</span>}</div>
      <p className={`text-xs ${full ? "mt-1 line-clamp-4" : "truncate"}`}>{post.caption}</p>
      {(full || post.status === "due") && <p className="mt-2 text-xs font-semibold">{POST_STATUS[post.status]}</p>}
    </div>
  );
}
