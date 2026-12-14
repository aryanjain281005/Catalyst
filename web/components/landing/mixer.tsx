"use client";

import { useState } from "react";
import { BandTag, ScoreDiscs } from "@/components/leads/score";
import { band, priority } from "@/lib/scoring";

const ADVICE = {
  hot: "Call today.",
  warm: "Send a follow-up this week.",
  cold: "Leave it to a campaign.",
} as const;

/** The score, live: the same formula and drawing the app uses, with the two inputs in the visitor's hands. */
export function Mixer() {
  const [fit, setFit] = useState(82);
  const [engagement, setEngagement] = useState(54);
  const score = priority(fit, engagement)!;
  const sliders = [
    { id: "fit", name: "Fit", hint: "Do they look like people who bought?", value: fit, set: setFit, ink: "[--ink:var(--cyan)]" },
    { id: "engagement", name: "Engagement", hint: "What have they done lately?", value: engagement, set: setEngagement, ink: "[--ink:var(--magenta)]" },
  ];
  return (
    <div>
      <ScoreDiscs fit={fit} engagement={engagement} priority={score} />
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        {sliders.map((s) => (
          <label key={s.id} className={`block ${s.ink}`}>
            <span className="flex items-baseline justify-between font-bold">{s.name}<span className="tabular-nums">{s.value}</span></span>
            <input type="range" min={0} max={100} value={s.value} onChange={(e) => s.set(Number(e.target.value))} className="ink-range mt-2 w-full" />
            <span className="mt-1 block text-sm">{s.hint}</span>
          </label>
        ))}
      </div>
      <p className="mt-6 flex items-center gap-3 text-lg font-semibold" aria-live="polite"><BandTag band={band(score)} /> {ADVICE[band(score)]}</p>
    </div>
  );
}
