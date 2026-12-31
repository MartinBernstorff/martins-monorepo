import { HotkeyButton, Input } from "@martins-monorepo/ui-lib";
import { useState } from "react";
import type { ReactNode } from "react";

import { HostDataContext, createHostApi, createHostData } from "../shared/api/index.ts";
import {
  HostPasswordSchema,
  readHostPassword,
  usePending,
  writeHostPassword,
} from "../shared/lib/index.ts";
import type { HostPassword } from "../shared/lib/index.ts";
import { ErrorText, Wordmark } from "../shared/ui/index.ts";

function LoginForm({ onLogin }: { onLogin: (password: HostPassword) => void }) {
  const [text, setText] = useState("");
  const { error, isPending, run } = usePending();
  const password = HostPasswordSchema.safeParse(text);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 p-6">
      <Wordmark />
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (password.success) {
            run(async () => {
              await createHostApi(password.data).games();
              writeHostPassword(password.data);
              onLogin(password.data);
            });
          }
        }}
      >
        <label htmlFor="password">Værtens kodeord</label>
        <Input
          id="password"
          nativeInput
          size="lg"
          type="password"
          autoComplete="current-password"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        <HotkeyButton
          hotkey="Mod+Enter"
          type="submit"
          size="xl"
          disabled={!password.success || isPending}
        >
          Log ind
        </HotkeyButton>
        <ErrorText>{error}</ErrorText>
      </form>
    </main>
  );
}

function LoggedIn({ password, children }: { password: HostPassword; children: ReactNode }) {
  const [data] = useState(() => createHostData(password));
  return <HostDataContext value={data}>{children}</HostDataContext>;
}

export function HostGate({ children }: { children: ReactNode }) {
  const [password, setPassword] = useState(readHostPassword);
  return password === null ? (
    <LoginForm onLogin={setPassword} />
  ) : (
    <LoggedIn password={password}>{children}</LoggedIn>
  );
}
