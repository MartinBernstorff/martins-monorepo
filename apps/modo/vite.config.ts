import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const SERVICE_WORKER = "service-worker";

const nameEveryChunkInThePage: Plugin = {
  name: "name-every-chunk-in-the-page",
  transformIndexHtml: {
    order: "post",
    handler: (_page, { bundle = {} }) =>
      Object.values(bundle)
        .filter((file) => file.type === "chunk" && !file.isEntry)
        .map(({ fileName }) => ({
          tag: "link",
          attrs: { rel: "modulepreload", crossorigin: true, href: `/${fileName}` },
          injectTo: "head",
        })),
  },
};

export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    nameEveryChunkInThePage,
  ],
  build: {
    rolldownOptions: {
      input: { index: "index.html", [SERVICE_WORKER]: "service-worker/main.ts" },
      output: {
        entryFileNames: ({ name }) =>
          name === SERVICE_WORKER ? "[name].js" : "assets/[name]-[hash].js",
      },
    },
  },
  server: { proxy: { "/api": `http://127.0.0.1:${process.env["MODO_PORT"] ?? "3791"}` } },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "web",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}"],
          setupFiles: ["./vitest.setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "server",
          environment: "node",
          include: ["{server,service-worker,cli}/**/*.test.ts"],
        },
      },
    ],
  },
});
