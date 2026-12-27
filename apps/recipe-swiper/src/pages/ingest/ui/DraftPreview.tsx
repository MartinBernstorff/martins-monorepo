import type { Hotkey } from "@tanstack/react-hotkeys";
import { ImageOff, LoaderCircle, Plus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Directions, Ingredients, RecipeEditForm, Section } from "@/entities/recipe";
import type { CourseName } from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { proxiedPhotoUrl } from "../api/photo";
import type { RecipeDraft, RemotePhotoUrl } from "../model/recipe-draft";

type View = "preview" | "edit";
type Fields = RecipeDraft["fields"];

export function DraftPreview({
  draft,
  courses,
  creating,
  onChange,
  onDiscard,
  onCreate,
}: {
  draft: RecipeDraft;
  courses: readonly CourseName[];
  creating: boolean;
  onChange: (draft: RecipeDraft) => void;
  onDiscard: () => void;
  onCreate: () => void;
}) {
  const [view, setView] = useState<View>("preview");
  const hasTitle = draft.fields.Title.trim() !== "";
  const change = (fields: Partial<Fields>) => {
    onChange({ ...draft, fields: { ...draft.fields, ...fields } });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
        <h1 className="flex-1 text-lg font-semibold">New recipe</h1>
        <fieldset className="flex gap-1">
          <legend className="sr-only">View</legend>
          <ViewButton
            hotkey="P"
            selected={view === "preview"}
            onClick={() => {
              setView("preview");
            }}
          >
            Preview
          </ViewButton>
          <ViewButton
            hotkey="E"
            selected={view === "edit"}
            onClick={() => {
              setView("edit");
            }}
          >
            Edit
          </ViewButton>
        </fieldset>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {view === "preview" ? (
          <Preview fields={draft.fields} photoUrl={draft.photoUrl} />
        ) : (
          <RecipeEditForm fields={draft.fields} courses={courses} onChange={change} />
        )}
      </div>

      <footer className="flex shrink-0 gap-3 border-t px-4 pt-3 pb-6">
        <HotkeyButton
          hotkey="Escape"
          ignoreInputs
          variant="outline"
          className="h-14 flex-1 rounded-2xl text-base"
          disabled={creating}
          onClick={onDiscard}
        >
          <X className="size-5" aria-hidden />
          Discard
        </HotkeyButton>
        <HotkeyButton
          hotkey="Mod+Enter"
          className="h-14 flex-1 rounded-2xl text-base"
          kbdClassName="bg-primary-foreground/20 text-primary-foreground"
          disabled={creating || !hasTitle}
          onClick={onCreate}
        >
          {creating ? (
            <LoaderCircle className="size-5 animate-spin" aria-hidden />
          ) : (
            <Plus className="size-5" aria-hidden />
          )}
          {creating ? "Creating…" : "Create"}
        </HotkeyButton>
      </footer>
    </div>
  );
}

function ViewButton({
  hotkey,
  selected,
  onClick,
  children,
}: {
  hotkey: Hotkey;
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <HotkeyButton
      hotkey={hotkey}
      size="sm"
      variant={selected ? "secondary" : "ghost"}
      aria-pressed={selected}
      className={cn(!selected && "text-muted-foreground")}
      onClick={onClick}
    >
      {children}
    </HotkeyButton>
  );
}

function Preview({ fields, photoUrl }: { fields: Fields; photoUrl: RemotePhotoUrl | null }) {
  return (
    <div className="flex flex-col gap-6 px-5 pt-5 pb-8">
      {photoUrl !== null && <DraftPhoto key={photoUrl} url={photoUrl} />}
      <div className="flex flex-col gap-3">
        <h2 className="text-2xl leading-tight font-semibold text-balance">{fields.Title}</h2>
        <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {fields.ServingSize && <Fact label="Servings">{fields.ServingSize}</Fact>}
          {fields.PreparationTime > 0 && <Fact label="Prep">{fields.PreparationTime} min</Fact>}
          {fields.CookingTime > 0 && <Fact label="Cook">{fields.CookingTime} min</Fact>}
        </dl>
        {fields.Courses.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {fields.Courses.map((course) => (
              <li
                key={course}
                className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
              >
                {course}
              </li>
            ))}
          </ul>
        )}
      </div>
      {fields.Ingredients && (
        <Section title="Ingredients">
          <Ingredients text={fields.Ingredients} />
        </Section>
      )}
      {fields.Directions && (
        <Section title="Directions">
          <Directions text={fields.Directions} />
        </Section>
      )}
      {fields.Notes && (
        <Section title="Notes">
          <p className="leading-relaxed whitespace-pre-line">{fields.Notes}</p>
        </Section>
      )}
      <Section title="Source">
        <p className="break-all">{fields.Source}</p>
      </Section>
    </div>
  );
}

function DraftPhoto({ url }: { url: RemotePhotoUrl }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-muted">
      {failed ? (
        <div className="flex size-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
          <ImageOff className="size-6" aria-hidden />
          The photo could not be loaded. The recipe will be created without it.
        </div>
      ) : (
        <img
          src={proxiedPhotoUrl(url)}
          alt=""
          className="size-full object-cover"
          onError={() => {
            setFailed(true);
          }}
        />
      )}
    </div>
  );
}

function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}
