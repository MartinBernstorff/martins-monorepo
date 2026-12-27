import { CookingPot } from "lucide-react";
import { photoUrl, type Recipe } from "@/entities/recipe";

export function RecipeThumbnail({ recipe }: { recipe: Recipe | null }) {
  if (recipe?.photo) {
    return (
      <img
        src={photoUrl(recipe.photo)}
        alt=""
        className="size-12 shrink-0 rounded-xl object-cover"
      />
    );
  }
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-amber-100 to-orange-200 dark:from-amber-950 dark:to-orange-900">
      <CookingPot className="size-6 text-orange-950/25 dark:text-orange-100/25" aria-hidden />
    </span>
  );
}
