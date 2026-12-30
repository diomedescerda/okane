import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

import { bootScript } from "./src/styles/boot.ts";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "okane-style-boot",
      transformIndexHtml: () => [{ tag: "script", children: bootScript(), injectTo: "head" }],
    },
  ],
  server: {
    port: 5173,
    proxy: {
      // In dev, talk to the Go API directly and keep cookies same-origin.
      "/api": "http://localhost:8080",
    },
  },
});
