import type { DeckName } from "@/shared/api";

export function shortName(name: DeckName): string {
  return name.split("::").at(-1) || name;
}
