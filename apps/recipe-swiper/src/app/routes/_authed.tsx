import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { readSession } from "@/shared/api";

export const Route = createFileRoute("/_authed")({
  codeSplitGroupings: [],
  beforeLoad: () => {
    const session = readSession();
    if (!session) throw redirect({ to: "/sign-in" });
    return { session };
  },
  component: Outlet,
});
