"use client";

import { createContext, use } from "react";

const Recorded = createContext(false);
export const RecordedProvider = Recorded.Provider;
export const useRecorded = () => use(Recorded);

/** Marks AI text that comes from a saved run instead of a live one. Shows nothing when the AI is live. */
export function RecordedTag({ className = "" }: { className?: string }) {
  return useRecorded() ? (
    <span title="A real answer from an earlier run on this sample data, played back because no AI key is set" className={`inline-block rounded-sm border border-input bg-card px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-foreground ${className}`}>Recorded output</span>
  ) : null;
}
