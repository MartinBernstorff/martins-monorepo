import type { ReactNode } from "react";
import type { RecipeText } from "@/shared/api";
import { recipeSections, type RecipeSection } from "../lib/recipe-sections";

function keyedSections(text: RecipeText) {
  return recipeSections(text).map((section, position) => ({ key: `${position}`, section }));
}

function keyedLines(section: RecipeSection) {
  return section.lines.map((text, position) => ({ key: `${position}`, text }));
}

export function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function Ingredients({ text }: { text: RecipeText }) {
  return (
    <SubRecipes text={text}>
      {(section) => (
        <ul className="flex flex-col gap-1.5">
          {keyedLines(section).map((line) =>
            line.text === "" ? (
              <li key={line.key} aria-hidden className="h-2" />
            ) : (
              <li key={line.key} className="border-b border-border/60 pb-1.5">
                {line.text}
              </li>
            ),
          )}
        </ul>
      )}
    </SubRecipes>
  );
}

export function Directions({ text }: { text: RecipeText }) {
  return (
    <SubRecipes text={text}>
      {(section) => (
        <div className="leading-relaxed">
          {keyedLines(section).map((line) => (
            <p key={line.key} className="min-h-lh">
              {line.text}
            </p>
          ))}
        </div>
      )}
    </SubRecipes>
  );
}

function SubRecipes({
  text,
  children,
}: {
  text: RecipeText;
  children: (section: RecipeSection) => ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      {keyedSections(text).map(({ key, section }) => (
        <div key={key} className="flex flex-col gap-1.5">
          {section.name !== null && <h4 className="text-base font-semibold">{section.name}</h4>}
          {children(section)}
        </div>
      ))}
    </div>
  );
}
