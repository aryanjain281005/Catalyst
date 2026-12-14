/** Two inks overprinting: Fit and Engagement make Priority. */
export function Logo({ className = "", mark = false }: { className?: string; mark?: boolean }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 36 24" className="h-6 w-9 shrink-0" aria-hidden>
        <circle cx="12" cy="12" r="12" fill="var(--cyan)" />
        <circle cx="24" cy="12" r="12" fill="var(--magenta)" />
        <path d="M18 1.6a12 12 0 0 1 0 20.8 12 12 0 0 1 0-20.8Z" fill="var(--overprint)" />
      </svg>
      <span className={`text-2xl leading-none font-extrabold [font-stretch:66%] ${mark ? "max-lg:md:sr-only" : ""}`}>GrowthLoop</span>
    </span>
  );
}
