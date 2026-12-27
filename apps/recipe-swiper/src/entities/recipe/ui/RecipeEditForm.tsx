import type { Hotkey } from "@tanstack/react-hotkeys";
import { Check, Star } from "lucide-react";
import type { ReactNode } from "react";
import {
  MAX_RATING,
  MinutesSchema,
  RatingSchema,
  RecipeTextSchema,
  type CourseName,
  type Minutes,
  type Rating,
  type RecipeText,
} from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { stars } from "../model/recipe";
import type { EditableRecipeFields } from "../model/recipe-fields";

const COURSE_HOTKEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "0",
  "F",
  "G",
  "H",
  "J",
  "K",
  "L",
] as const satisfies readonly Hotkey[];

const STAR_HOTKEYS = [
  "Shift+1",
  "Shift+2",
  "Shift+3",
  "Shift+4",
  "Shift+5",
] as const satisfies readonly Hotkey[];

function text(value: string): RecipeText {
  return RecipeTextSchema.parse(value);
}

export function RecipeEditForm({
  fields,
  courses,
  onChange,
}: {
  fields: EditableRecipeFields;
  courses: readonly CourseName[];
  onChange: (fields: Partial<EditableRecipeFields>) => void;
}) {
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="flex flex-col gap-4 px-5 pt-5 pb-8"
      onKeyDown={(event) => {
        const { target } = event;
        if (
          event.key === "Escape" &&
          (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
        )
          target.blur();
      }}
    >
      <Field label="Title">
        <Input
          value={fields.Title}
          onChange={(event) => {
            onChange({ Title: text(event.target.value) });
          }}
        />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Servings">
          <Input
            value={fields.ServingSize}
            onChange={(event) => {
              onChange({ ServingSize: text(event.target.value) });
            }}
          />
        </Field>
        <MinutesField
          label="Prep (min)"
          value={fields.PreparationTime}
          onChange={(minutes) => {
            onChange({ PreparationTime: minutes });
          }}
        />
        <MinutesField
          label="Cook (min)"
          value={fields.CookingTime}
          onChange={(minutes) => {
            onChange({ CookingTime: minutes });
          }}
        />
      </div>
      <RatingField
        rating={fields.Rating}
        onChange={(rating) => {
          onChange({ Rating: rating });
        }}
      />
      {courses.length > 0 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Courses</legend>
          <div className="flex flex-wrap gap-1.5">
            {courses.map((course, index) => {
              const selected = fields.Courses.includes(course);
              const hotkey = COURSE_HOTKEYS[index];
              const toggle = () => {
                onChange({
                  Courses: selected
                    ? fields.Courses.filter((chosen) => chosen !== course)
                    : courses.filter((name) => name === course || fields.Courses.includes(name)),
                });
              };
              const content = (
                <>
                  <Check className={cn(!selected && "invisible")} aria-hidden />
                  {course}
                </>
              );
              return hotkey === undefined ? (
                <Button
                  key={course}
                  size="sm"
                  variant={selected ? "secondary" : "outline"}
                  aria-pressed={selected}
                  onClick={toggle}
                >
                  {content}
                </Button>
              ) : (
                <HotkeyButton
                  key={course}
                  hotkey={hotkey}
                  size="sm"
                  variant={selected ? "secondary" : "outline"}
                  aria-pressed={selected}
                  onClick={toggle}
                >
                  {content}
                </HotkeyButton>
              );
            })}
          </div>
        </fieldset>
      )}
      <Field label="Ingredients">
        <Textarea
          value={fields.Ingredients}
          className="min-h-40"
          onChange={(event) => {
            onChange({ Ingredients: text(event.target.value) });
          }}
        />
      </Field>
      <Field label="Directions">
        <Textarea
          value={fields.Directions}
          className="min-h-40"
          onChange={(event) => {
            onChange({ Directions: text(event.target.value) });
          }}
        />
      </Field>
      <Field label="Notes">
        <Textarea
          value={fields.Notes}
          onChange={(event) => {
            onChange({ Notes: text(event.target.value) });
          }}
        />
      </Field>
      <Field label="Source">
        <Input
          value={fields.Source}
          onChange={(event) => {
            onChange({ Source: text(event.target.value) });
          }}
        />
      </Field>
    </div>
  );
}

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    // oxlint-disable-next-line jsx-a11y/label-has-associated-control
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

function RatingField({ rating, onChange }: { rating: Rating; onChange: (rating: Rating) => void }) {
  const shown = stars(rating);
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Rating</legend>
      <div className="flex flex-wrap gap-1.5">
        {STAR_HOTKEYS.map((hotkey, index) => {
          const value = RatingSchema.parse(index + 1);
          return (
            <HotkeyButton
              key={hotkey}
              hotkey={hotkey}
              ignoreInputs
              size="sm"
              variant="outline"
              aria-label={`${value} of ${MAX_RATING} stars`}
              aria-pressed={value === shown}
              onClick={() => {
                onChange(value);
              }}
            >
              <Star
                aria-hidden
                className={
                  value <= shown ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"
                }
              />
            </HotkeyButton>
          );
        })}
      </div>
    </fieldset>
  );
}

function MinutesField({
  label,
  value,
  onChange,
}: {
  label: ReactNode;
  value: Minutes;
  onChange: (minutes: Minutes) => void;
}) {
  return (
    <Field label={label}>
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        value={value}
        onChange={(event) => {
          const parsed = MinutesSchema.safeParse(
            event.target.value === "" ? 0 : Number(event.target.value),
          );
          if (parsed.success) onChange(parsed.data);
        }}
      />
    </Field>
  );
}
