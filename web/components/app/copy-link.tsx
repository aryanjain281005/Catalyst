"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { copyText } from "./copy-buttons";

export function CopyLink({ url }: { url: string }) {
  return <Button variant="outline" size="sm" onClick={async () => { if (await copyText(url)) toast.success("Link copied"); }}>Copy link</Button>;
}
