import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { EmailSchema, PasswordSchema, signIn } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Kbd } from "@/shared/ui/kbd";

const CredentialsSchema = z.object({
  email: EmailSchema,
  password: PasswordSchema,
});

export function SignInPage() {
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: (form: FormData) => {
      const credentials = CredentialsSchema.safeParse(Object.fromEntries(form));
      if (!credentials.success) {
        return Promise.reject(new Error("Enter your email address and password."));
      }
      return signIn(credentials.data.email, credentials.data.password);
    },
    onSuccess: () => navigate({ to: "/" }),
  });

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Sign in</h1>
        <p className="text-sm text-muted-foreground">
          Use your Recipe Keeper account. Your password is sent to Recipe Keeper and not stored.
        </p>
      </header>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className="text-sm font-medium">
            Email
          </label>
          <Input id="email" name="email" type="email" autoComplete="username" required />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="password" className="text-sm font-medium">
            Password
          </label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        <Button type="submit" size="lg" disabled={mutation.isPending}>
          {mutation.isPending ? "Signing in…" : "Sign in"}
          <Kbd className="bg-primary-foreground/20 text-primary-foreground">↵</Kbd>
        </Button>
        <p role="alert" className="min-h-10 text-sm text-destructive">
          {mutation.error?.message}
        </p>
      </form>
    </main>
  );
}
