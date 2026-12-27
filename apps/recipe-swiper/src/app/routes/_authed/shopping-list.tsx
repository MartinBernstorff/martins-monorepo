import { createFileRoute } from "@tanstack/react-router";
import { ShoppingListPage } from "@/pages/shopping-list";

export const Route = createFileRoute("/_authed/shopping-list")({
  component: ShoppingListRoute,
});

function ShoppingListRoute() {
  const { session } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  return (
    <ShoppingListPage
      session={session}
      onBack={() => {
        void navigate({ to: "/" });
      }}
    />
  );
}
