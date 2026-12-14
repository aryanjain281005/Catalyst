"use client";

import { createContext, use } from "react";

type Playback = {
  /** The sample business. Its example requests have recorded answers. */
  sample: boolean;
  /** No AI key is set, so only recorded answers work. */
  keyless: boolean;
  /** Real email is set up for this business. */
  email: boolean;
};
const Context = createContext<Playback>({ sample: false, keyless: false, email: false });
export const PlaybackProvider = Context.Provider;
export const usePlayback = () => use(Context);

/** Marks AI text that is a saved answer from an earlier run on the sample business. */
export function RecordedTag({ className = "" }: { className?: string }) {
  return <span title="A real answer from an earlier run on this sample data, played back because the AI wasn't available" className={`inline-block rounded-sm border border-input bg-card px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-foreground ${className}`}>Recorded output</span>;
}
