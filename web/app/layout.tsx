import type { Metadata } from "next";
import { Anek_Devanagari, Archivo } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
/** For Hindi. It has the same width axis as Archivo, and browsers fetch it only when a page has Devanagari letters. */
const anek = Anek_Devanagari({ variable: "--font-anek", subsets: ["devanagari"], axes: ["wdth"], preload: false });

export const metadata: Metadata = {
  title: { default: "Catalyst", template: "%s | Catalyst" },
  description: "Capture leads, score them, follow up and run campaigns in one connected loop.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} ${anek.variable} h-full antialiased`}>
      <body className="min-h-full">
        {children}
        <Toaster position="bottom-right" mobileOffset={{ bottom: 84 }} />
      </body>
    </html>
  );
}
