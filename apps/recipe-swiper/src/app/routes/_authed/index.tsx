import { createFileRoute } from "@tanstack/react-router";
import { DeckPage } from "@/pages/deck";

export const Route = createFileRoute("/_authed/")({
  codeSplitGroupings: [],
  component: DeckRoute,
});

function DeckRoute() {
  const { session } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  return (
    <DeckPage
      session={session}
      onOpenIngest={() => {
        void navigate({ to: "/ingest" });
      }}
      onOpenShoppingList={() => {
        void navigate({ to: "/shopping-list" });
      }}
    />
  );
}
