import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import {
  AnkiAddressSchema,
  ApiKeySchema,
  queryClient,
  readSettings,
  ShowDurationsSchema,
  updateSettings,
} from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Input } from "@/shared/ui/input";

const SettingsFormSchema = z.object({
  address: z.string().trim().pipe(AnkiAddressSchema),
  apiKey: z
    .string()
    .trim()
    .transform((key) => (key === "" ? null : key))
    .pipe(ApiKeySchema.nullable()),
});
type SettingsField = keyof z.infer<typeof SettingsFormSchema>;

const FIELD_ERRORS: Record<SettingsField, string> = {
  address: "Enter the address AnkiConnect is reachable at, e.g. https://mac.tailnet.ts.net.",
  apiKey: "Enter AnkiConnect's apiKey, or leave the field empty.",
};

function invalidFieldOf(error: z.ZodError): SettingsField {
  return error.issues.some((issue) => issue.path[0] === "apiKey") ? "apiKey" : "address";
}

export function SettingsPage() {
  const navigate = useNavigate();
  const [settings] = useState(readSettings);
  const [invalidField, setInvalidField] = useState<SettingsField | null>(null);
  const [showDurations, setShowDurations] = useState(settings.showDurations);
  const canGoBack = settings.address !== null;

  function save(form: FormData): void {
    const parsed = SettingsFormSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) {
      setInvalidField(invalidFieldOf(parsed.error));
      return;
    }
    const previous = readSettings();
    updateSettings({ ...parsed.data, showDurations });
    if (previous.address !== parsed.data.address || previous.apiKey !== parsed.data.apiKey) {
      void queryClient.invalidateQueries();
    }
    void navigate({ to: "/" });
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Where AnkiConnect is reachable, e.g. your Mac's <code>tailscale serve</code> address.
        </p>
      </header>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save(new FormData(event.currentTarget));
        }}
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="address" className="text-sm font-medium">
            AnkiConnect address
          </label>
          <Input
            id="address"
            name="address"
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="https://mac.tailnet.ts.net"
            defaultValue={settings.address ?? ""}
            aria-invalid={invalidField === "address" ? true : undefined}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="apiKey" className="text-sm font-medium">
            API key <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Input
            id="apiKey"
            name="apiKey"
            type="password"
            autoComplete="off"
            defaultValue={settings.apiKey ?? ""}
            aria-invalid={invalidField === "apiKey" ? true : undefined}
          />
          <p className="text-xs text-muted-foreground">
            Only if AnkiConnect's config sets an <code>apiKey</code>.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <span id="showDurations" className="text-sm font-medium">
            Intervals on answer buttons
          </span>
          <HotkeyButton
            type="button"
            variant="outline"
            className="justify-between"
            hotkey="D"
            aria-labelledby="showDurations"
            aria-pressed={showDurations}
            onClick={() => {
              setShowDurations(ShowDurationsSchema.parse(!showDurations));
            }}
          >
            <span className="flex-1 text-left">{showDurations ? "Shown" : "Hidden"}</span>
          </HotkeyButton>
          <p className="text-xs text-muted-foreground">Saved on this device only.</p>
        </div>
        <p className="text-xs text-muted-foreground">
          AnkiConnect's <code>webCorsOriginList</code> must include{" "}
          <code className="break-all">{globalThis.location.origin}</code>.
        </p>
        <div className="flex gap-2">
          {canGoBack && (
            <HotkeyButton
              type="button"
              variant="outline"
              size="lg"
              className="flex-1"
              hotkey="Escape"
              onClick={() => void navigate({ to: "/" })}
            >
              Cancel
            </HotkeyButton>
          )}
          <HotkeyButton
            type="submit"
            size="lg"
            className="flex-1"
            hotkey="Enter"
            kbdClassName="bg-primary-foreground/20 text-primary-foreground"
          >
            Save
          </HotkeyButton>
        </div>
        <p role="alert" className="min-h-10 text-sm text-destructive">
          {invalidField === null ? null : FIELD_ERRORS[invalidField]}
        </p>
      </form>
    </main>
  );
}
