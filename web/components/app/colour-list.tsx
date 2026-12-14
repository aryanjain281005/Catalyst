"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_COLOURS } from "@/lib/colours";

/** Up to six brand colours, each with the browser's own colour picker. */
export function ColourList({ colours, onChange }: { colours: string[]; onChange: (colours: string[]) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {colours.map((c, i) => (
        <span key={i} className="flex items-center rounded-md border border-input bg-card pl-1.5">
          <label className="flex cursor-pointer items-center gap-2 py-1 text-sm tabular-nums">
            <input type="color" aria-label={`Brand colour ${i + 1}`} value={c} onChange={(e) => onChange(colours.map((x, n) => (n === i ? e.target.value : x)))} className="size-7 cursor-pointer rounded-sm border-0 bg-transparent p-0" />
            {c}
          </label>
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove colour ${i + 1}`} onClick={() => onChange(colours.filter((_, n) => n !== i))}><X /></Button>
        </span>
      ))}
      {colours.length < MAX_COLOURS && <Button type="button" variant="outline" onClick={() => onChange([...colours, "#3520a8"])}><Plus /> Add colour</Button>}
    </div>
  );
}
