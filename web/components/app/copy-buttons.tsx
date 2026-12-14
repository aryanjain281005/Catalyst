"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fileName } from "@/lib/outreach";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    toast.error("Your browser blocked copying. Select the text and copy it yourself.");
    return false;
  }
}

/** Takes a finished text out of the app: to the clipboard, or as a file. */
export function CopyButtons({ text, title, variant = "ghost" }: { text: string; title: string; variant?: "ghost" | "outline" }) {
  return (
    <>
      <Button type="button" variant={variant} size="sm" onClick={async () => { if (await copyText(text)) toast.success("Copied"); }}>Copy</Button>
      <Button type="button" variant={variant} size="sm" onClick={() => {
        const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
        Object.assign(document.createElement("a"), { href: url, download: fileName(title) }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>Download .txt</Button>
    </>
  );
}
