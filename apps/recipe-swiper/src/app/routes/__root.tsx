import { createRootRoute, Outlet, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { subscribeSession } from "@/shared/api";
import { Toaster } from "@/shared/ui/sonner";

export const Route = createRootRoute({
  component: RootLayout,
});

function RootLayout() {
  const router = useRouter();
  useEffect(
    () =>
      subscribeSession(() => {
        void router.invalidate();
      }),
    [router],
  );
  return (
    <>
      <Outlet />
      <Toaster position="top-center" />
    </>
  );
}
