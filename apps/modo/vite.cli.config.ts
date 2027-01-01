import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: "cli/main.ts",
    outDir: "dist-cli",
    target: "node26",
    rolldownOptions: { output: { entryFileNames: "modo.mjs", codeSplitting: false } },
  },
});
