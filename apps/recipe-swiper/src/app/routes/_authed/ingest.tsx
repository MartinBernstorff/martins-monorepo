import { createFileRoute } from "@tanstack/react-router";
import { IngestPage } from "@/pages/ingest";

export const Route = createFileRoute("/_authed/ingest")({
  component: IngestRoute,
});

function IngestRoute() {
  const { session } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  return (
    <IngestPage
      session={session}
      onClose={() => {
        void navigate({ to: "/" });
      }}
    />
  );
}
