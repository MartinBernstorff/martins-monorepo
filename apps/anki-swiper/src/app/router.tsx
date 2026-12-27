import { createRouter } from "@tanstack/react-router";
import { AnkiFailurePage } from "@/pages/anki-failure";
import { routeTree } from "./routeTree.gen";

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultErrorComponent: ({ error, reset }) => <AnkiFailurePage error={error} onDismiss={reset} />,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
