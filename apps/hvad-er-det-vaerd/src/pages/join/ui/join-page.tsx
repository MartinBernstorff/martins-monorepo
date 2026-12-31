import { HotkeyButton } from "@martins-monorepo/ui-lib";

import { navigate } from "../../../shared/lib/index.ts";
import { Wordmark } from "../../../shared/ui/index.ts";
import { CodeForm } from "./code-form.tsx";

export function JoinPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 p-6">
      <Wordmark />
      <CodeForm
        submitLabel="Find spillet"
        onFound={(code) => {
          navigate(`/spil/${code}`);
        }}
      />
      <HotkeyButton
        hotkey="V"
        variant="link"
        onClick={() => {
          navigate("/vaert");
        }}
      >
        Jeg er vært
      </HotkeyButton>
    </main>
  );
}
