export function keyed<T>(items: readonly T[], nameOf: (item: T) => string) {
  const seen = new Map<string, number>();
  return items.map((item, index) => {
    const name = nameOf(item);
    const occurrence = seen.get(name) ?? 0;
    seen.set(name, occurrence + 1);
    return { key: `${name}#${occurrence}`, item, index };
  });
}
