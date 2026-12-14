/**
 * The score mark, drawn from the numbers: each disc grows with its score, and
 * the overlap widens with the priority the two scores make together.
 */
export function discs(fit: number, engagement: number, priority: number) {
  const r1 = 62 + 0.56 * fit;
  const r2 = 62 + 0.56 * engagement;
  const overlap = 34 + 0.72 * priority;
  const d = r1 + r2 - overlap;
  const left = 200 - (2 * r1 + 2 * r2 - overlap) / 2;
  const x1 = left + r1;
  const x2 = x1 + d;
  const a = (d * d + r1 * r1 - r2 * r2) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const n = (v: number) => Math.round(v * 10) / 10;
  const meet = x1 + a;
  return {
    r1: n(r1), r2: n(r2), x1: n(x1), x2: n(x2), overlap: n(overlap),
    /** Middles of the cyan-only part, the overlap and the magenta-only part. */
    fitX: n((left + x2 - r2) / 2), bothX: n((x2 - r2 + x1 + r1) / 2), engagementX: n((x1 + r1 + x2 + r2) / 2),
    lens: `M${n(meet)} ${n(122 - h)}A${n(r1)} ${n(r1)} 0 0 1 ${n(meet)} ${n(122 + h)}A${n(r2)} ${n(r2)} 0 0 1 ${n(meet)} ${n(122 - h)}Z`,
  };
}
