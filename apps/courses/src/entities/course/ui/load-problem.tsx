import { HotkeyButton } from "@martins-monorepo/ui-lib";

export function LoadProblem({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p>Couldn’t load {what}. Check that you are on the tailnet, then try again.</p>
      <HotkeyButton variant="outline" hotkey="R" onClick={onRetry}>
        Try again
      </HotkeyButton>
    </div>
  );
}
