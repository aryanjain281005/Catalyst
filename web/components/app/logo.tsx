/** Two inks overprinting: Fit and Engagement make Priority. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 36 24" className="h-6 w-9" aria-hidden>
        <circle cx="12" cy="12" r="12" fill="#00aeda" />
        <circle cx="24" cy="12" r="12" fill="#e8327c" />
        <path d="M18 1.6a12 12 0 0 1 0 20.8 12 12 0 0 1 0-20.8Z" fill="#6a56e0" />
      </svg>
      <span className="text-xl font-bold [font-stretch:78%]">GrowthLoop</span>
    </span>
  );
}
