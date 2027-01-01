import type { TagColor } from "@martins-monorepo/modo-model";
import { cn } from "@martins-monorepo/ui-lib";

const DOTS: Record<TagColor, string> = {
  gray: "bg-neutral-400",
  red: "bg-red-500",
  orange: "bg-orange-500",
  yellow: "bg-yellow-400",
  green: "bg-green-500",
  blue: "bg-blue-500",
  purple: "bg-purple-500",
  pink: "bg-pink-500",
};

export const TAG_TINTS: Record<TagColor, string | undefined> = {
  gray: undefined,
  red: "border-red-200 bg-red-100 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200",
  orange:
    "border-orange-200 bg-orange-100 text-orange-900 dark:border-orange-900 dark:bg-orange-950 dark:text-orange-200",
  yellow:
    "border-yellow-200 bg-yellow-100 text-yellow-900 dark:border-yellow-900 dark:bg-yellow-950 dark:text-yellow-200",
  green:
    "border-green-200 bg-green-100 text-green-900 dark:border-green-900 dark:bg-green-950 dark:text-green-200",
  blue: "border-blue-200 bg-blue-100 text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200",
  purple:
    "border-purple-200 bg-purple-100 text-purple-900 dark:border-purple-900 dark:bg-purple-950 dark:text-purple-200",
  pink: "border-pink-200 bg-pink-100 text-pink-900 dark:border-pink-900 dark:bg-pink-950 dark:text-pink-200",
};

export const TAG_BUTTON_TINTS: Record<TagColor, string | undefined> = {
  gray: undefined,
  red: cn(
    TAG_TINTS.red,
    "hover:bg-red-200 data-pressed:bg-red-200 dark:hover:bg-red-900 dark:data-pressed:bg-red-900",
  ),
  orange: cn(
    TAG_TINTS.orange,
    "hover:bg-orange-200 data-pressed:bg-orange-200 dark:hover:bg-orange-900 dark:data-pressed:bg-orange-900",
  ),
  yellow: cn(
    TAG_TINTS.yellow,
    "hover:bg-yellow-200 data-pressed:bg-yellow-200 dark:hover:bg-yellow-900 dark:data-pressed:bg-yellow-900",
  ),
  green: cn(
    TAG_TINTS.green,
    "hover:bg-green-200 data-pressed:bg-green-200 dark:hover:bg-green-900 dark:data-pressed:bg-green-900",
  ),
  blue: cn(
    TAG_TINTS.blue,
    "hover:bg-blue-200 data-pressed:bg-blue-200 dark:hover:bg-blue-900 dark:data-pressed:bg-blue-900",
  ),
  purple: cn(
    TAG_TINTS.purple,
    "hover:bg-purple-200 data-pressed:bg-purple-200 dark:hover:bg-purple-900 dark:data-pressed:bg-purple-900",
  ),
  pink: cn(
    TAG_TINTS.pink,
    "hover:bg-pink-200 data-pressed:bg-pink-200 dark:hover:bg-pink-900 dark:data-pressed:bg-pink-900",
  ),
};

export function TagDot({ color }: { color: TagColor }) {
  return <span aria-hidden="true" className={cn("size-3 shrink-0 rounded-full", DOTS[color])} />;
}
