import { discs } from "@/lib/discs";
import type { Band } from "@/lib/scoring";

const BAND: Record<Band, { label: string; className: string }> = {
  hot: { label: "Hot", className: "bg-magenta text-white" },
  warm: { label: "Warm", className: "bg-yellow text-key" },
  cold: { label: "Cold", className: "bg-secondary text-foreground" },
};

export function BandTag({ band }: { band: Band | null }) {
  if (!band) return <span className="text-sm text-muted-foreground">Not scored</span>;
  return <span className={`inline-block rounded-sm px-2 py-0.5 text-xs leading-5 font-bold ${BAND[band].className}`}>{BAND[band].label}</span>;
}

/** Compact pair of scores for tables and cards: Fit in cyan dots, Engagement in magenta. */
export function ScoreBars({ fit, engagement }: { fit: number | null; engagement: number }) {
  const row = (name: string, value: number | null, color: string) => (
    <div className="grid grid-cols-[4.75rem_minmax(2.5rem,1fr)_1.5rem] items-center gap-2 text-xs">
      <span className="text-muted-foreground">{name}</span>
      <span className="dots block bg-foreground/15" aria-hidden>
        <span className={`block h-full ${color}`} style={{ width: `${value ?? 0}%` }} />
      </span>
      <span className="text-right font-semibold tabular-nums">{value ?? "–"}</span>
    </div>
  );
  return <div className="grid min-w-40 gap-1">{row("Fit", fit, "bg-cyan")}{row("Engagement", engagement, "bg-magenta")}</div>;
}

type Discs = { fit: number | null; engagement: number; priority: number | null; className?: string; still?: boolean };

/** The signature mark: two inks overlap, and the overlap is the priority. */
export function ScoreDiscs({ fit, engagement, priority, className = "", still = false }: Discs) {
  const name = priority === null
    ? `Engagement ${engagement} out of 100. Not scored for fit yet.`
    : `Priority ${priority} out of 100, from fit ${fit} and engagement ${engagement}`;
  const d = discs(fit ?? 0, engagement, priority ?? 0);
  const move = (side: string) => (still ? undefined : side);
  const size = Math.min(76, d.overlap * 0.78);
  return (
    <svg viewBox="0 0 400 276" role="img" aria-label={name} className={`w-full ${className}`}>
      <circle className={move("ink-left")} cx={d.x1} cy="122" r={d.r1} fill="var(--cyan)" fillOpacity={fit === null ? 0.35 : 1} />
      <circle className={move("ink-right")} cx={d.x2} cy="122" r={d.r2} fill="var(--magenta)" />
      <path className={move("ink-both")} d={d.lens} fill="var(--overprint)" />
      <g textAnchor="middle" className={`figure ${move("ink-both") ?? ""}`}>
        <text x={d.fitX} y="138" fontSize="46" fill="var(--key)">{fit ?? "–"}</text>
        <text x={d.bothX} y={122 + size * 0.35} fontSize={size} fill="#fff">{priority ?? "–"}</text>
        <text x={d.engagementX} y="138" fontSize="46" fill="#fff">{engagement}</text>
      </g>
      <g fill="var(--key)" fontSize="17" fontWeight="650" className="[font-stretch:88%]">
        <text x={Math.min(d.fitX, d.bothX - 58)} y="268" textAnchor="middle">Fit</text>
        <text x={d.bothX} y="268" textAnchor="middle">Priority</text>
        <text x={Math.max(d.engagementX - 44, d.bothX + 42)} y="268">Engagement</text>
      </g>
    </svg>
  );
}
