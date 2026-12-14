"use client";

import { Button } from "@/components/ui/button";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="max-w-md py-16">
      <h1 className="text-3xl">This page didn&rsquo;t load</h1>
      <p className="mt-2 mb-6 text-muted-foreground">Your data is safe. Check your connection, then load the page again.</p>
      <Button onClick={reset}>Load again</Button>
    </div>
  );
}
