import { navigate } from "../../../shared/lib/index.ts";
import { Wordmark } from "../../../shared/ui/index.ts";
import { CodeForm } from "./code-form.tsx";

export function TvPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 p-6">
      <Wordmark />
      <CodeForm
        submitLabel="Vis på storskærmen"
        onFound={(code) => {
          navigate(`/tv/${code}`);
        }}
      />
    </main>
  );
}
