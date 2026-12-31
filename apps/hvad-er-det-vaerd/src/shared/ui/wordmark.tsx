import { Sun } from "./illustrations.tsx";

export function Wordmark() {
  return (
    <div className="flex items-center gap-4">
      <Sun className="size-24 shrink-0" />
      <h1 className="font-bold font-heading text-4xl leading-none">Hvad er det værd?</h1>
    </div>
  );
}
