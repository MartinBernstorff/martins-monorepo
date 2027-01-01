import { ActionToastProvider } from "@martins-monorepo/ui-lib";
import { RouterProvider, createBrowserHistory } from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { createBoardActions, createBoardCollections } from "../pages/board/index.ts";
import { createModoApi, followChanges } from "../shared/api/index.ts";
import { createAppRouter } from "./router.tsx";

export function App({ history }: { history?: RouterHistory }) {
  const [collections] = useState(() => createBoardCollections(createModoApi()));
  const [router] = useState(() =>
    createAppRouter(history ?? createBrowserHistory(), {
      collections,
      actions: createBoardActions(collections),
    }),
  );
  useEffect(
    () =>
      followChanges(() => {
        void collections.refetch();
      }),
    [collections],
  );
  return (
    <ActionToastProvider>
      <RouterProvider router={router} />
    </ActionToastProvider>
  );
}
