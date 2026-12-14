import type { Band } from "@/lib/scoring";

const BAND: Record<Band, { label: string; className: string }> = {
  hot: { label: "Hot", className: "bg-magenta text-white" },
  warm: { label: "Warm", className: "bg-yellow/35 text-foreground" },
  cold: { label: "Cold", className: "bg-muted text-muted-foreground" },
};

export function BandTag({ band }: { band: Band | null }) {
  if (!band) return <span className="text-sm text-muted-foreground">Not scored</span>;
  return <span className={`inline-block rounded-sm px-2 py-0.5 text-xs font-semibold ${BAND[band].className}`}>{BAND[band].label}</span>;
}

/** Compact pair of bars for tables and cards: Fit in cyan, Engagement in magenta. */
export function ScoreBars({ fit, engagement }: { fit: number | null; engagement: number }) {
  const row = (name: string, value: number | null, color: string) => (
    <div className="grid grid-cols-[4.75rem_1fr_1.75rem] items-center gap-2 text-xs">
      <span className="text-muted-foreground">{name}</span>
      <span className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
        <span className={`block h-full rounded-full ${color}`} style={{ width: `${value ?? 0}%` }} />
      </span>
      <span className="text-right tabular-nums">{value ?? "–"}</span>
    </div>
  );
  return <div className="grid min-w-40 gap-1">{row("Fit", fit, "bg-cyan")}{row("Engagement", engagement, "bg-magenta")}</div>;
}

/** The signature mark: two inks overlap, and the overlap is the priority. */
export function ScoreDiscs({ fit, engagement, priority }: { fit: number | null; engagement: number; priority: number | null }) {
  const name = priority === null
    ? `Engagement ${engagement} out of 100. Not scored for fit yet.`
    : `Priority ${priority} out of 100, from fit ${fit} and engagement ${engagement}`;
  return (
    <svg viewBox="0 0 400 240" role="img" aria-label={name} className="w-full max-w-md">
      <circle cx="140" cy="120" r="118" fill="var(--cyan)" />
      <circle cx="260" cy="120" r="118" fill="var(--magenta)" />
      <path d="M200 18.4a118 118 0 0 1 0 203.2 118 118 0 0 1 0-203.2Z" fill="var(--overprint)" />
      <g fill="#fff" textAnchor="middle" className="[font-stretch:78%]">
        <text x="80" y="122" fontSize="46" fontWeight="700">{fit ?? "–"}</text>
        <text x="80" y="148" fontSize="17">Fit</text>
        <text x="200" y="126" fontSize="68" fontWeight="700">{priority ?? "–"}</text>
        <text x="200" y="154" fontSize="18">Priority</text>
        <text x="320" y="122" fontSize="46" fontWeight="700">{engagement}</text>
        <text x="320" y="148" fontSize="17">Engagement</text>
      </g>
    </svg>
  );
}
