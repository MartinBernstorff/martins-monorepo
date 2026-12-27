import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { RouterProvider } from "@tanstack/react-router";
import "./index.css";
import { queryClient } from "@/shared/api";
import { router } from "./router";

async function start(): Promise<void> {
  const rootElement = document.querySelector("#root");
  if (!rootElement) throw new Error("Root element not found");
  await router.load();
  createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <HotkeysProvider>
          <RouterProvider router={router} />
        </HotkeysProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

// oxlint-disable-next-line unicorn/prefer-top-level-await
void start();
