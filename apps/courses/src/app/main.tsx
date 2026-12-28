import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "@martins-monorepo/ui-lib/styles.css";
import "@martins-monorepo/ui-lib/themes/honey.css";

import { App } from "./app.tsx";

const rootElement = document.querySelector("#root");
if (rootElement === null) {
  throw new Error("Missing #root element");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
