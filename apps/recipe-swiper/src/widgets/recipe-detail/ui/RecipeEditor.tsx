import { Check, LoaderCircle, Pencil, X } from "lucide-react";
import { RecipeEditForm, type EditableRecipeFields } from "@/entities/recipe";
import type { CourseName } from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import type { RecipeEditState } from "../model/recipe-edit";

export function RecipeEditor({
  state,
  courses,
  onChange,
  onCancel,
  onSave,
}: {
  state: Extract<RecipeEditState, { status: "editing" }>;
  courses: readonly CourseName[];
  onChange: (fields: Partial<EditableRecipeFields>) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { fields, changed, saving } = state;
  const hasTitle = fields.Title.trim() !== "";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
        <Pencil className="size-5 text-primary" aria-hidden />
        <h2 className="flex-1 text-lg font-semibold">Edit recipe</h2>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <RecipeEditForm fields={fields} courses={courses} onChange={onChange} />
      </div>

      <footer className="flex shrink-0 gap-3 border-t px-4 pt-3 pb-6">
        <HotkeyButton
          hotkey="Escape"
          ignoreInputs
          variant="outline"
          className="h-14 flex-1 rounded-2xl text-base"
          disabled={saving}
          onClick={onCancel}
        >
          <X className="size-5" aria-hidden />
          Cancel
        </HotkeyButton>
        <HotkeyButton
          hotkey="Mod+Enter"
          className="h-14 flex-1 rounded-2xl text-base"
          kbdClassName="bg-primary-foreground/20 text-primary-foreground"
          disabled={!changed || !hasTitle || saving}
          onClick={onSave}
        >
          {saving ? (
            <LoaderCircle className="size-5 animate-spin" aria-hidden />
          ) : (
            <Check className="size-5" aria-hidden />
          )}
          {saving ? "Saving…" : "Save"}
        </HotkeyButton>
      </footer>
    </div>
  );
}
