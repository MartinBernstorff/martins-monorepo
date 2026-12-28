import { MissionSchema } from "@martins-monorepo/course-format";
import type { Mission } from "@martins-monorepo/course-format";
import { Button, HotkeyButton, Kbd, Textarea, useIsMobile } from "@martins-monorepo/ui-lib";
import { useState } from "react";

export function MissionStatement({
  mission,
  onSave,
}: {
  mission: Mission;
  onSave: (mission: Mission) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  if (isEditing) {
    return (
      <MissionForm
        mission={mission}
        onSave={(changed) => {
          setIsEditing(false);
          onSave(changed);
        }}
        onCancel={() => {
          setIsEditing(false);
        }}
      />
    );
  }
  return (
    <div className="flex items-start justify-between gap-4">
      <p className="whitespace-pre-line text-pretty text-lg leading-snug">
        {mission === "" ? (
          <span className="text-muted-foreground">
            No mission yet. Say what you want to be able to do.
          </span>
        ) : (
          mission
        )}
      </p>
      <HotkeyButton
        className="shrink-0"
        variant="ghost"
        size="sm"
        hotkey="M"
        onClick={() => {
          setIsEditing(true);
        }}
      >
        Edit mission
      </HotkeyButton>
    </div>
  );
}

function MissionForm({
  mission,
  onSave,
  onCancel,
}: {
  mission: Mission;
  onSave: (mission: Mission) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState<string>(mission);
  const isMobile = useIsMobile();
  const changed = MissionSchema.safeParse(text);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed.success) {
          onSave(changed.data);
        }
      }}
    >
      <Textarea
        ref={(textarea) => {
          textarea?.focus();
        }}
        aria-label="Mission"
        aria-describedby="mission-note"
        aria-invalid={changed.success ? undefined : true}
        rows={3}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            onCancel();
          }
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <HotkeyButton type="submit" size="sm" hotkey="Mod+Enter" disabled={!changed.success}>
          Save
        </HotkeyButton>
        <Button variant="ghost" size="sm" aria-keyshortcuts="Escape" onClick={onCancel}>
          Cancel {isMobile ? undefined : <Kbd aria-hidden="true">Esc</Kbd>}
        </Button>
        <p id="mission-note" className="text-muted-foreground text-sm">
          {changed.success
            ? "Shapes the lessons written from now on."
            : "Keep it under 1000 characters."}
        </p>
      </div>
    </form>
  );
}
