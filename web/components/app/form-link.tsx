import { renderSVG } from "uqr";
import { CopyLink } from "./copy-link";

/** A public form address as a link and a QR code, for a bio, a poster or a counter. */
export function FormLink({ url, name, open }: { url: string; name: string; open: boolean }) {
  if (!open) return <p className="mt-3 max-w-prose text-sm text-muted-foreground">Your form is off. It needs SUPABASE_SECRET_KEY on the server, see docs/DEPLOY.md.</p>;
  const svg = renderSVG(url, { border: 2, blackColor: "#15103d", whiteColor: "#ffffff" });
  const image = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-5">
      {/* eslint-disable-next-line @next/next/no-img-element -- made here, so there is nothing to optimise */}
      <img src={image} alt={`QR code for ${url}`} className="size-36 rounded-lg border" />
      <div className="min-w-0 flex-1 basis-56">
        <a href={url} target="_blank" rel="noreferrer" className="font-semibold break-all text-primary underline-offset-4 hover:underline">{url.replace(/^https?:\/\//, "")}</a>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyLink url={url} />
          <a href={image} download={`${name}-qr.svg`} className="inline-flex h-8 items-center rounded-md border border-input bg-card px-2.5 text-[0.8rem] font-semibold hover:bg-muted">Download QR code</a>
        </div>
      </div>
    </div>
  );
}
