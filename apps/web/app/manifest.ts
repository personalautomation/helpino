import type { MetadataRoute } from "next";

// The installed app: its own window, the Helpino name and icon, opening `/`,
// which sends the person to the language they chose.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Helpino",
    short_name: "Helpino",
    description: "Free help with your obligations in Portugal, step by step, in your language.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1d5fa8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
