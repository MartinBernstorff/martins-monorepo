import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { RouterProvider } from "@tanstack/react-router";
import "./index.css";
import { queryClient } from "@/shared/api";
import { initErrorReporting, reportRenderError } from "@/shared/lib/error-reporting";
import { router } from "./router";

const rootElement = document.querySelector("#root");
if (!rootElement) throw new Error("Root element not found");

initErrorReporting();

createRoot(rootElement, {
  onUncaughtError: reportRenderError,
  onCaughtError: reportRenderError,
  onRecoverableError: reportRenderError,
}).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <HotkeysProvider>
        <RouterProvider router={router} />
      </HotkeysProvider>
    </QueryClientProvider>
  </StrictMode>,
);
