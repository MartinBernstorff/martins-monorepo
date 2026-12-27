import { defineConfig } from "vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath } from "node:url";

const FUNCTIONS_ORIGIN = "http://localhost:8788";
const FUNCTIONS_ROUTES = ["/health", "/image", "/rk"];

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: "react",
      routesDirectory: "./src/app/routes",
      generatedRouteTree: "./src/app/routeTree.gen.ts",
      autoCodeSplitting: true,
      enableRouteTreeFormatting: false,
    }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      injectRegister: "inline",
      includeManifestIcons: false,
      manifest: {
        id: "/",
        name: "Recipe Swiper",
        short_name: "Swiper",
        description: "Plan meals by swiping through your recipes.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        theme_color: "#ffffff",
        background_color: "#ffffff",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["index.html", "assets/*.{js,css}", "assets/geist-latin-*.woff2"],
        navigateFallbackDenylist: FUNCTIONS_ROUTES.map(
          (route) => new RegExp(`^${route}(?:[/?]|$)`, "u"),
        ),
      },
    }),
  ],
  server: {
    proxy: Object.fromEntries(FUNCTIONS_ROUTES.map((route) => [route, FUNCTIONS_ORIGIN])),
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
