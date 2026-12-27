import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { ankiFailureKind, isConnectionFailure, isRpcError, useSettings } from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";

const PRIMARY_KBD = "bg-primary-foreground/20 text-primary-foreground";

type AnkiFailurePageProps = {
  error: unknown;
  onDismiss: () => void;
};

export function AnkiFailurePage({ error, onDismiss }: AnkiFailurePageProps) {
  const router = useRouter();
  const navigate = useNavigate();
  const queryErrorResetBoundary = useQueryErrorResetBoundary();
  const { address } = useSettings();
  const unauthorized = ankiFailureKind(error) === "unauthorized";

  return (
    <main
      role="alert"
      className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4"
    >
      {isConnectionFailure(error) ? (
        <header className="flex flex-col gap-3">
          <h1 className="text-2xl font-semibold">Can't reach Anki</h1>
          {address !== null && (
            <p className="text-sm break-all text-muted-foreground">Tried {address}.</p>
          )}
          <p className="text-sm">Check that:</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            <li>
              Anki is open on your Mac
              {isRpcError(error, "collectionUnavailable") && ", with a profile loaded"}.
            </li>
            <li>Your Mac is awake, and this device and the Mac are on your tailnet.</li>
            <li>
              AnkiConnect's <code>webCorsOriginList</code> includes{" "}
              <code className="break-all">{globalThis.location.origin}</code>. A blocked origin
              looks the same as an unreachable Anki.
            </li>
          </ul>
        </header>
      ) : unauthorized ? (
        <header className="flex flex-col gap-3">
          <h1 className="text-2xl font-semibold">Wrong API key</h1>
          <p className="text-sm">
            AnkiConnect rejected the API key. Set it in settings to AnkiConnect's{" "}
            <code>apiKey</code> config value.
          </p>
        </header>
      ) : (
        <header className="flex flex-col gap-3">
          <h1 className="text-2xl font-semibold">Something went wrong</h1>
          <p className="text-sm break-words text-muted-foreground">
            {error instanceof Error ? error.message : "An unexpected error occurred."}
          </p>
        </header>
      )}
      <div className="flex gap-2">
        <HotkeyButton
          variant={unauthorized ? "default" : "outline"}
          size="lg"
          className="flex-1"
          hotkey="S"
          kbdClassName={unauthorized ? PRIMARY_KBD : ""}
          onClick={() => {
            onDismiss();
            void navigate({ to: "/settings" });
          }}
        >
          Settings
        </HotkeyButton>
        <HotkeyButton
          variant={unauthorized ? "outline" : "default"}
          size="lg"
          className="flex-1"
          hotkey="R"
          alternativeHotkeys={["Enter"]}
          kbdClassName={unauthorized ? "" : PRIMARY_KBD}
          onClick={() => {
            queryErrorResetBoundary.reset();
            onDismiss();
            void router.invalidate();
          }}
        >
          Retry
        </HotkeyButton>
      </div>
    </main>
  );
}
