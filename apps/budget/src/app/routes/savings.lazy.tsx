import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { SavingsPage } from "../../pages/savings/index.ts";
import { useScope } from "../scope.ts";

const route = getRouteApi("/savings");

export const Route = createLazyRoute("/savings")({ component: SavingsRoute });

function SavingsRoute() {
  const { asset, ...view } = route.useSearch();
  const navigate = useNavigate();
  return (
    <SavingsPage
      scope={useScope()}
      view={view}
      onViewChange={(next) => {
        void navigate({ to: "/savings", search: { ...next, asset } });
      }}
      openAssetId={asset}
      onOpenAssetChange={(next) => {
        void navigate({ to: "/savings", search: { ...view, asset: next } });
      }}
    />
  );
}
