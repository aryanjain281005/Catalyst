"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { loadSample } from "./actions";

export function SampleButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      className="h-10 bg-card px-4"
      disabled={pending}
      onClick={() => start(async () => {
        const result = await loadSample();
        if (result?.error) toast.error(result.error);
      })}
    >
      {pending ? "Loading sample…" : "Use the sample business"}
    </Button>
  );
}
