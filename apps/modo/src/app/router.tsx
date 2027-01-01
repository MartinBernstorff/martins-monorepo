import { BoardIdSchema } from "@martins-monorepo/modo-model";
import type { BoardId } from "@martins-monorepo/modo-model";
import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";

import { BoardPage } from "../pages/board/index.ts";
import type { createBoardActions, createBoardCollections } from "../pages/board/index.ts";

type AppContext = {
  collections: ReturnType<typeof createBoardCollections>;
  actions: ReturnType<typeof createBoardActions>;
};

const rootRoute = createRootRouteWithContext<AppContext>()({
  component: () => (
    <div className="flex min-h-dvh flex-col md:h-dvh">
      <Outlet />
    </div>
  ),
});

function Board({ boardId }: { boardId: BoardId | undefined }) {
  const context = rootRoute.useRouteContext();
  const navigate = rootRoute.useNavigate();
  return (
    <BoardPage
      {...context}
      boardId={boardId}
      onOpenBoard={(id) => {
        void navigate({ to: "/$boardId", params: { boardId: id } });
      }}
    />
  );
}

const lastBoardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => <Board boardId={undefined} />,
});

const boardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/$boardId",
  component: function ChosenBoard() {
    const { boardId } = boardRoute.useParams();
    return <Board boardId={BoardIdSchema.safeParse(boardId).data} />;
  },
});

export function createAppRouter(history: RouterHistory, context: AppContext) {
  return createRouter({
    routeTree: rootRoute.addChildren([lastBoardRoute, boardRoute]),
    history,
    context,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
