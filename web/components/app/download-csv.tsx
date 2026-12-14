import { Download } from "lucide-react";

/** A plain link, so the browser handles the download. */
export function DownloadCsv({ href, children = "Download CSV" }: { href: string; children?: React.ReactNode }) {
  return <a href={href} download className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-primary underline-offset-4 hover:underline"><Download className="size-4" aria-hidden />{children}</a>;
}
