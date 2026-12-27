import type { Hotkey } from "@tanstack/react-hotkeys";
import { Ban, Check, Eraser, Trash2 } from "lucide-react";
import type { CourseName } from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { ROW_HOTKEYS } from "../lib/row-hotkeys";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import type { Count } from "@/shared/lib/count";
import {
  courseMode,
  nextCourseMode,
  withCourseMode,
  type CourseMode,
  type CourseOption,
  type StoredCourseFilter,
} from "../model/course-filter";

export function CourseFilterSheet({
  open,
  onOpenChange,
  courses,
  missing,
  stored,
  onChange,
  matchCount,
  totalCount,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses: readonly CourseOption[];
  missing: readonly CourseName[];
  stored: StoredCourseFilter;
  onChange: (next: StoredCourseFilter) => void;
  matchCount: Count;
  totalCount: Count;
}) {
  const isEmpty = Object.keys(stored).length === 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[85dvh] max-w-md rounded-t-3xl">
        <SheetHeader className="pb-0">
          <SheetTitle>Filter by course</SheetTitle>
          <SheetDescription>
            Tap to include, again to exclude. Recipes without a course always show.
          </SheetDescription>
        </SheetHeader>

        <ul className="grid min-h-0 grid-cols-2 gap-2 overflow-y-auto px-4">
          {courses.map((course, index) => {
            const mode = courseMode(stored, course.name);
            const hotkey = ROW_HOTKEYS[index];
            return (
              <li key={course.name}>
                <CourseRow
                  course={course}
                  mode={mode}
                  hotkey={hotkey}
                  onClick={() => {
                    onChange(withCourseMode(stored, course.name, nextCourseMode(mode)));
                  }}
                />
              </li>
            );
          })}
          {courses.length === 0 && (
            <li className="col-span-2 py-6 text-center text-muted-foreground">Loading courses…</li>
          )}
        </ul>

        {missing.length > 0 && (
          <div className="mx-4 flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-2">
            <p className="min-w-0 text-xs text-muted-foreground">
              No longer in Recipe Keeper, ignored:{" "}
              <span className="font-medium text-foreground">{missing.join(", ")}</span>
            </p>
            <HotkeyButton
              hotkey="X"
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange(missing.reduce((next, name) => withCourseMode(next, name, null), stored));
              }}
            >
              <Trash2 aria-hidden />
              Forget
            </HotkeyButton>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-t px-4 pt-3 pb-4">
          <p className="text-sm text-muted-foreground tabular-nums">
            {matchCount} of {totalCount} recipes match
          </p>
          <HotkeyButton
            hotkey="C"
            variant="outline"
            size="sm"
            disabled={isEmpty}
            onClick={() => {
              onChange({});
            }}
          >
            <Eraser aria-hidden />
            Clear
          </HotkeyButton>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const MODE_LABEL = { include: "Included", exclude: "Excluded" } as const satisfies Record<
  CourseMode,
  string
>;

function CourseRow({
  course,
  mode,
  hotkey,
  onClick,
}: {
  course: CourseOption;
  mode: CourseMode | null;
  hotkey: Hotkey | undefined;
  onClick: () => void;
}) {
  const className = cn(
    "h-11 w-full justify-start gap-2 rounded-xl px-2.5 text-sm",
    mode === "include" &&
      "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100",
    mode === "exclude" &&
      "border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100",
  );
  const label = `${course.name}: ${mode === null ? "any" : MODE_LABEL[mode]}`;
  const content = (
    <>
      <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden>
        {mode === "include" && <Check className="size-4" />}
        {mode === "exclude" && <Ban className="size-4" />}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-left",
          mode === "exclude" && "line-through decoration-rose-400",
        )}
      >
        {course.name}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">{course.recipeCount}</span>
    </>
  );

  if (hotkey === undefined) {
    return (
      <Button
        variant="outline"
        className={className}
        aria-label={label}
        aria-pressed={mode !== null}
        onClick={onClick}
      >
        {content}
      </Button>
    );
  }
  return (
    <HotkeyButton
      hotkey={hotkey}
      variant="outline"
      className={className}
      aria-label={label}
      aria-pressed={mode !== null}
      onClick={onClick}
    >
      {content}
    </HotkeyButton>
  );
}
