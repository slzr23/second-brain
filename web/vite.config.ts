import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // GitHub Pages serves the demo under /second-brain/; Firebase Hosting serves at the root.
  base: process.env.BASE_PATH ?? "/",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // The bank and Strava come back through /api/…: the server must answer, not the cached page.
      workbox: { navigateFallbackDenylist: [/^\/api\//] },
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Second cerveau",
        short_name: "Cerveau",
        description: "Sport, pensées et finances au même endroit.",
        lang: "fr",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#000000",
        theme_color: "#000000",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});
