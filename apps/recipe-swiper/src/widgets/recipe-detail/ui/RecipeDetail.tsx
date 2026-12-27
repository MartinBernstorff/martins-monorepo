import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import type { Recipe } from "@/entities/recipe";
import type { AnthropicApiKey, CourseName } from "@/shared/api";
import { useAiClean, type SaveRecipe } from "../model/ai-clean";
import { useRecipeEdit } from "../model/recipe-edit";
import { AiCleanPreview } from "./AiCleanPreview";
import { CookingView } from "./CookingView";
import { RecipeEditor } from "./RecipeEditor";

export function RecipeDetail({
  recipe,
  actions,
  anthropicApiKey,
  courses,
  onSaveRecipe,
  onOpenSettings,
  onClose,
}: {
  recipe: Recipe | null;
  actions?: ReactNode;
  anthropicApiKey: AnthropicApiKey | null;
  courses: readonly CourseName[];
  onSaveRecipe: SaveRecipe;
  onOpenSettings: (() => void) | null;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {recipe && (
        <motion.dialog
          key={recipe.id}
          open
          aria-modal
          aria-label={recipe.title}
          className="fixed inset-0 z-30 m-0 flex size-full max-h-none max-w-none justify-center border-0 bg-black/50 p-0 text-foreground"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <DetailContent
            recipe={recipe}
            actions={actions}
            anthropicApiKey={anthropicApiKey}
            courses={courses}
            onSaveRecipe={onSaveRecipe}
            onOpenSettings={onOpenSettings}
            onClose={onClose}
          />
        </motion.dialog>
      )}
    </AnimatePresence>
  );
}

function DetailContent({
  recipe,
  actions,
  anthropicApiKey,
  courses,
  onSaveRecipe,
  onOpenSettings,
  onClose,
}: {
  recipe: Recipe;
  actions: ReactNode;
  anthropicApiKey: AnthropicApiKey | null;
  courses: readonly CourseName[];
  onSaveRecipe: SaveRecipe;
  onOpenSettings: (() => void) | null;
  onClose: () => void;
}) {
  const clean = useAiClean(recipe, anthropicApiKey, onSaveRecipe);
  const canClean = recipe.ingredients !== null || recipe.directions !== null;
  const edit = useRecipeEdit(recipe, onSaveRecipe);
  const courseChoices = [...new Set([...courses, ...recipe.courses])].toSorted((a, b) =>
    a.localeCompare(b),
  );
  return (
    <motion.div
      className="relative flex h-dvh w-full max-w-md flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      initial={{ y: 48 }}
      animate={{ y: 0 }}
      transition={{ type: "spring", stiffness: 500, damping: 40 }}
    >
      {clean.state.status === "closed" ? (
        edit.state.status === "editing" ? (
          <RecipeEditor
            state={edit.state}
            courses={courseChoices}
            onChange={edit.change}
            onCancel={edit.cancel}
            onSave={edit.commit}
          />
        ) : (
          <CookingView
            recipe={recipe}
            apiKey={anthropicApiKey}
            actions={actions}
            canClean={canClean}
            onEdit={edit.start}
            onClean={clean.start}
            onOpenSettings={onOpenSettings}
            onClose={onClose}
          />
        )
      ) : (
        <AiCleanPreview
          state={clean.state}
          original={recipe}
          onRun={clean.run}
          onDiscard={clean.discard}
          onCommit={clean.commit}
          onOpenSettings={onOpenSettings}
        />
      )}
    </motion.div>
  );
}
