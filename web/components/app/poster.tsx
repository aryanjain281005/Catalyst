import { textOn } from "@/lib/colours";

/** Paper and dot colours that print well together, like a short screen-print run. */
const INKS = [
  { paper: "bg-magenta text-white", dots: "text-yellow" }, { paper: "bg-cyan text-key", dots: "text-overprint" },
  { paper: "bg-yellow text-key", dots: "text-magenta" }, { paper: "bg-overprint text-white", dots: "text-cyan" },
];
const seedOf = (seed: string | number) => (typeof seed === "number" ? seed : [...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) >>> 9);

/** A flat ink panel with halftone art in one corner. The same seed always prints the same poster. */
export function Poster({ seed, inks = [], className = "", children }: { seed: string | number; /** Colour codes to print with instead of ours: the paper, then the dots. */ inks?: string[]; className?: string; children: React.ReactNode }) {
  const n = seedOf(seed);
  const ink = INKS[n % INKS.length];
  const art = n % 3 === 1 ? "halftone-disc right-0 bottom-0 h-[110%] translate-x-[28%] translate-y-[32%]" : "halftone right-0 bottom-0 h-[85%]";
  const [paper, dots] = inks;
  return (
    <div className={`relative isolate overflow-hidden ${ink.paper} ${className}`} style={paper ? { background: paper, color: textOn(paper) } : undefined}>
      <span className={`absolute -z-10 aspect-square ${art} ${ink.dots}`} style={dots ? { color: dots } : undefined} aria-hidden />
      {children}
    </div>
  );
}
