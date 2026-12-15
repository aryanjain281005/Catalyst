import type { MetadataRoute } from "next";

/** Lets the owner add Catalyst to a phone's home screen, which is also what lets iPhones show the morning reminder. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Catalyst",
    short_name: "Catalyst",
    description: "Today's money moves, leads, quotes and follow-ups for a small shop.",
    start_url: "/today",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffd400",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
