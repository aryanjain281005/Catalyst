"use client";

import { Dialog } from "@base-ui/react/dialog";
import { CalendarDays, Ellipsis, LayoutDashboard, ListTodo, Megaphone, MessagesSquare, Package, PenLine, Settings2, ShieldCheck, Sparkles, Store, TrendingDown, Users, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, ViewTransition } from "react";

type Item = { href: string; label: string; icon: LucideIcon };
const TODAY: Item = { href: "/today", label: "Today", icon: ListTodo };
const HOME: Item = { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard };
const COPILOT: Item = { href: "/copilot", label: "Copilot", icon: Sparkles };
const LEADS: Item = { href: "/leads", label: "Leads", icon: Users };
const FOLLOWUPS: Item = { href: "/followups", label: "Follow-ups", icon: MessagesSquare };
// The screens after leads follow the order of the loop.
const REST: Item[] = [
  { href: "/orders", label: "Orders", icon: Package },
  { href: "/insights/leaks", label: "Money leaks", icon: TrendingDown },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/content", label: "Content", icon: PenLine },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/trust", label: "AI checks", icon: ShieldCheck },
  { href: "/profile", label: "Business profile", icon: Store },
  { href: "/settings", label: "Settings", icon: Settings2 },
];

const isActive = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

/** Desktop and tablet: the current screen is a white tab cut out of the yellow rail. */
export function Rail() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="grid gap-0.5">
      {[TODAY, HOME, COPILOT, LEADS, FOLLOWUPS, ...REST].map(({ href, label, icon: Icon }) => {
        const active = isActive(path, href);
        return (
          <Link
            key={href} href={href} title={label} transitionTypes={["page"]} aria-current={active ? "page" : undefined}
            className={`relative flex h-11 items-center gap-3 rounded-l-lg pl-3.5 font-medium outline-none focus-visible:ring-2 focus-visible:ring-key focus-visible:ring-inset ${active ? "" : "transition-colors hover:bg-key/8"}`}
          >
            {active && <ViewTransition name="nav-tab" share="nav-tab" default="none"><span className="absolute inset-0 rounded-l-lg bg-background" aria-hidden /></ViewTransition>}
            <Icon className="relative size-[1.15rem] shrink-0" strokeWidth={active ? 2.4 : 2} aria-hidden />
            <span className={`relative max-lg:sr-only ${active ? "font-bold" : ""}`}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Phones: the main screens within reach of a thumb, and the rest one tap away. */
export function TabBar({ footer }: { footer?: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const more = [HOME, ...REST].some((l) => isActive(path, l.href));
  const tab = "flex h-15 flex-col items-center justify-center gap-1 text-[0.6875rem] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-key focus-visible:ring-inset";
  const pill = (active: boolean) => `flex h-7 w-12 items-center justify-center rounded-full transition-colors ${active ? "bg-key text-white" : ""}`;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-sidebar pb-[env(safe-area-inset-bottom)] text-sidebar-foreground md:hidden">
      {[TODAY, LEADS, COPILOT, FOLLOWUPS].map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} transitionTypes={["page"]} aria-current={isActive(path, href) ? "page" : undefined} className={tab}>
          <span className={pill(isActive(path, href))}><Icon className="size-[1.15rem]" aria-hidden /></span>{label}
        </Link>
      ))}
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger className={tab}><span className={pill(more)}><Ellipsis className="size-[1.15rem]" aria-hidden /></span>More</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-key/50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl bg-sidebar p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-sidebar-foreground transition-transform duration-300 ease-(--ease) outline-none data-ending-style:translate-y-full data-starting-style:translate-y-full">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-2xl">More screens</Dialog.Title>
              <Dialog.Close aria-label="Close" className="flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-key"><X className="size-5" /></Dialog.Close>
            </div>
            <ul className="mt-3 grid gap-2">
              {[HOME, ...REST].map(({ href, label, icon: Icon }) => (
                <li key={href}><Link href={href} transitionTypes={["page"]} onClick={() => setOpen(false)} aria-current={isActive(path, href) ? "page" : undefined}
                  className="flex h-13 items-center gap-3 rounded-lg bg-white px-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-key aria-[current]:bg-key aria-[current]:text-white"><Icon className="size-5" aria-hidden />{label}</Link></li>
              ))}
            </ul>
            {footer}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </nav>
  );
}
