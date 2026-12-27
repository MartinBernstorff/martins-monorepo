import { useLiveQuery } from "@tanstack/react-db";
import { ArrowLeft, Globe, LoaderCircle, RotateCcw } from "lucide-react";
import { useState, type ReactNode } from "react";
import { coursesCollection } from "@/entities/course";
import { useAnthropicApiKey, type Session } from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Input } from "@/shared/ui/input";
import { RecipeUrlSchema } from "../model/recipe-draft";
import { useCreateRecipe } from "../model/create-recipe";
import { useReadRecipe } from "../model/read-recipe";
import { DraftPreview } from "./DraftPreview";

const URL_INPUT_ID = "ingest-url";

export function IngestPage({ session, onClose }: { session: Session; onClose: () => void }) {
  const apiKey = useAnthropicApiKey(session.userName);
  const courses = coursesCollection(session);
  const {
    data: courseRows,
    isReady,
    isError,
  } = useLiveQuery((q) => q.from({ course: courses }), [courses]);
  const coursesSettled = isReady || isError;
  const courseNames = courseRows.map((course) => course.Name);
  const reader = useReadRecipe(apiKey, courseNames);
  const creator = useCreateRecipe(session, onClose);
  const [url, setUrl] = useState("");
  const parsedUrl = RecipeUrlSchema.safeParse(url.trim());
  const { state } = reader;

  if (state.status === "read") {
    return (
      <Column>
        <DraftPreview
          draft={state.draft}
          courses={courseNames}
          onChange={reader.edit}
          creating={creator.creating}
          onDiscard={reader.discard}
          onCreate={() => {
            creator.create(state.draft);
          }}
        />
      </Column>
    );
  }

  const reading = state.status === "reading";
  return (
    <Column>
      <header className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
        <HotkeyButton hotkey="Escape" variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeft aria-hidden />
          Back
        </HotkeyButton>
        <h1 className="text-lg font-semibold">Add a recipe</h1>
      </header>

      <form
        className="flex shrink-0 flex-col gap-2 px-4 pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (parsedUrl.success) reader.read(parsedUrl.data);
        }}
      >
        <label htmlFor={URL_INPUT_ID} className="font-medium">
          Recipe URL
        </label>
        <div className="flex items-center gap-2">
          <Input
            id={URL_INPUT_ID}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            // oxlint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            placeholder="https://…"
            value={url}
            disabled={reading}
            onChange={(event) => {
              setUrl(event.target.value);
            }}
          />
          <HotkeyButton
            type="submit"
            hotkey="Mod+Enter"
            size="sm"
            disabled={!parsedUrl.success || apiKey === null || reading || !coursesSettled}
          >
            <Globe aria-hidden />
            Read
          </HotkeyButton>
        </div>
      </form>

      {apiKey === null ? (
        <StatusBox>
          <p>Reading a recipe uses your own Anthropic API key. Add one in Settings on the deck.</p>
        </StatusBox>
      ) : state.status === "reading" ? (
        <StatusBox>
          <LoaderCircle className="size-8 animate-spin text-muted-foreground" aria-hidden />
          <p>Claude is reading the page and sorting the recipe into sub-recipes…</p>
        </StatusBox>
      ) : state.status === "failed" ? (
        <StatusBox>
          <p>{state.message}</p>
          <HotkeyButton
            hotkey="R"
            disabled={!parsedUrl.success}
            onClick={() => {
              if (parsedUrl.success) reader.read(parsedUrl.data);
            }}
          >
            <RotateCcw aria-hidden />
            Try again
          </HotkeyButton>
        </StatusBox>
      ) : null}
    </Column>
  );
}

function Column({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex h-dvh w-full max-w-md flex-col bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {children}
    </main>
  );
}

function StatusBox({ children }: { children: ReactNode }) {
  return (
    <output className="flex flex-col items-center gap-4 px-6 py-16 text-center text-muted-foreground">
      {children}
    </output>
  );
}
