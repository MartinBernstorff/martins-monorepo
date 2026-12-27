import { createFileRoute, redirect } from "@tanstack/react-router";
import { SignInPage } from "@/pages/sign-in";
import { readSession } from "@/shared/api";

export const Route = createFileRoute("/sign-in")({
  beforeLoad: () => {
    if (readSession()) throw redirect({ to: "/" });
  },
  component: SignInPage,
});
