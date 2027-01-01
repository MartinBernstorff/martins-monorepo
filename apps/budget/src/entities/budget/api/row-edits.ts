import type { RowEdit } from "../model/row-change.ts";

type EditableCollection<Row, Key extends string, Draft extends object> = {
  insert: (rows: Row[]) => unknown;
  update: (keys: Key[], callback: (drafts: Draft[]) => void) => unknown;
  delete: (keys: Key[]) => unknown;
};

export function applyRowEdits<Row extends object, Key extends string, Draft extends object>(
  collection: EditableCollection<Row, Key, Draft>,
  edits: readonly RowEdit<Row>[],
  getKey: (row: Row) => Key,
) {
  for (const { before, after } of edits) {
    if (after === undefined) {
      if (before !== undefined) {
        collection.delete([getKey(before)]);
      }
    } else if (before === undefined) {
      collection.insert([after]);
    } else {
      const changed = changedFields(before, after);
      collection.update([getKey(after)], ([draft]) => {
        for (const [field, value] of changed) {
          Reflect.set(draft ?? {}, field, value);
        }
      });
    }
  }
}

function changedFields(before: object, after: object) {
  return Object.entries(after).filter(
    ([field, value]) => JSON.stringify(value) !== JSON.stringify(Reflect.get(before, field)),
  );
}

export const reversed = <Row>(edits: readonly RowEdit<Row>[]) =>
  edits.map(({ before, after }) => ({ before: after, after: before })).toReversed();
