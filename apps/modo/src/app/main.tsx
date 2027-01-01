import { showActionToast } from "@martins-monorepo/ui-lib";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@martins-monorepo/ui-lib/styles.css";

import { App } from "./app.tsx";
import { installApp, isOutdated } from "./installed-app.ts";
import { followNewVersions } from "./new-versions.ts";

const rootElement = document.querySelector("#root");
if (rootElement === null) {
  throw new Error("Missing #root element");
}

function reload() {
  location.reload();
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  installApp();
  followNewVersions({
    isOutdated,
    reload,
    offer: () => {
      showActionToast({
        title: "There is a new version of Modo",
        action: { label: "Reload", hotkey: "Shift+R", onAction: reload },
      });
    },
  });
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
