import Link from "next/link";
import type { Analytics } from "@/lib/services/analytics";

/** The whole product in one strip: each step feeds the next. Inks run from cyan to yellow, like a printer's control strip. */
const STEPS: { key: keyof Analytics["loop"]; name: (n: number) => string; href: string; ink: string }[] = [
  { key: "leads", name: () => "leads came in", href: "/leads?status=all", ink: "bg-cyan text-key" },
  { key: "hot", name: () => "scored hot", href: "/leads?band=hot", ink: "bg-[#2e6fd8] text-white" },
  { key: "followups", name: (n) => `follow-up${n === 1 ? "" : "s"} scheduled`, href: "/followups?tab=running", ink: "bg-overprint text-white" },
  { key: "campaigns", name: (n) => `campaign${n === 1 ? "" : "s"} running`, href: "/campaigns", ink: "bg-[#8a1a94] text-white" },
  { key: "content", name: (n) => `piece${n === 1 ? "" : "s"} of content`, href: "/content", ink: "bg-magenta text-white" },
  { key: "posts", name: (n) => `post${n === 1 ? "" : "s"} scheduled`, href: "/calendar", ink: "bg-[#ff7a2f] text-key" },
  { key: "orders", name: (n) => `order${n === 1 ? "" : "s"} won`, href: "/leads?status=won", ink: "bg-yellow text-key" },
];

export function Loop({ loop }: Pick<Analytics, "loop">) {
  return (
    <nav aria-label="From lead to order">
      <ol className="grid grid-cols-2 overflow-hidden rounded-lg sm:grid-cols-4 xl:grid-cols-7">
        {STEPS.map(({ key, name, href, ink }) => (
          <li key={key} className="last:max-sm:col-span-2 last:sm:max-xl:col-span-2">
            <Link href={href} className={`group flex h-full flex-col justify-between gap-6 p-4 outline-none focus-visible:ring-3 focus-visible:ring-white focus-visible:ring-inset xl:h-44 ${ink}`}>
              <span className="figure text-6xl transition-transform duration-300 ease-(--ease) group-hover:-translate-y-1 xl:text-7xl">{loop[key]}</span>
              <span className="text-sm leading-tight font-semibold underline-offset-4 group-hover:underline">{name(loop[key])}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
