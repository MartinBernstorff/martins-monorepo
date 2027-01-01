import type { Task } from "@martins-monorepo/modo-model";

const normalize = (text: string) => text.toLocaleLowerCase();

export function searchWords(query: string): readonly string[] {
  return normalize(query).split(/\s+/u).filter(Boolean);
}

export function matchesWords({ title, notes }: Task, words: readonly string[]) {
  const text = normalize(`${title}\n${notes}`);
  return words.every((word) => text.includes(word));
}
