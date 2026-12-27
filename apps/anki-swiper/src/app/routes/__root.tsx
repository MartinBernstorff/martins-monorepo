import { createRootRoute, Outlet, redirect } from "@tanstack/react-router";
import { AnkiFailurePage } from "@/pages/anki-failure";
import { readSettings } from "@/shared/api";
import { Toaster } from "@/shared/ui/sonner";
import { useBackgroundBlockingFailure } from "../model/blocking-failure";

export const Route = createRootRoute({
  beforeLoad: ({ location }) => {
    if (location.pathname !== "/settings" && readSettings().address === null) {
      throw redirect({ to: "/settings" });
    }
  },
  component: RootLayout,
});

function RootLayout() {
  const failure = useBackgroundBlockingFailure();
  return (
    <>
      {failure === null ? (
        <Outlet />
      ) : (
        <AnkiFailurePage error={failure.error} onDismiss={failure.dismiss} />
      )}
      <Toaster position="top-center" />
    </>
  );
}
