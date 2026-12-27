import { z } from "zod";
import { sync, type SyncOptions } from "./client";
import {
  compareRkTimestamps,
  maxRkTimestamp,
  previousRkTimestampTick,
  SyncEntityBaseSchema,
  syncEntityResponseSchema,
  type AccessToken,
  type EntityId,
  type RkTimestamp,
  type SyncEntityType,
} from "./schemas";

export type PulledPage<T> = {
  items: T[];
  deletedIds: EntityId[];
  watermark: RkTimestamp;
  hasMore: boolean;
};

export async function* pullPages<T extends z.ZodType>(
  accessToken: AccessToken,
  type: SyncEntityType,
  entitySchema: T,
  watermark: RkTimestamp,
  options: SyncOptions = {},
): AsyncGenerator<PulledPage<z.infer<T>>> {
  const responseKey = `${type}SyncEntityResponse`;
  const responseSchema = z
    .record(z.string(), z.unknown())
    .transform((body) => body[responseKey])
    .pipe(syncEntityResponseSchema(z.unknown()));

  let from = watermark;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop
    const response = await sync(
      accessToken,
      {
        [`${type}SyncEntityRequest`]: {
          MaxLastModified: from,
          SyncEntities: [],
          LocalChangesIds: [],
        },
      },
      responseSchema,
      options,
    );

    const items: z.infer<T>[] = [];
    const deletedIds: EntityId[] = [];
    let pageMax = from;
    for (const raw of response.UpdatedServerItems) {
      const base = SyncEntityBaseSchema.parse(raw);
      if (base.LastModified !== null) pageMax = maxRkTimestamp(pageMax, base.LastModified);
      if (base.IsDeleted) deletedIds.push(base.Id);
      else items.push(entitySchema.parse(raw));
    }

    if (!response.HasMoreUpdatedServerItems) {
      from = maxRkTimestamp(pageMax, response.MaxLastModified);
      yield { items, deletedIds, watermark: from, hasMore: false };
      return;
    }
    const next = nextPageWatermark(from, pageMax);
    if (next === null) {
      yield { items, deletedIds, watermark: from, hasMore: false };
      return;
    }
    from = next;
    yield { items, deletedIds, watermark: from, hasMore: true };
  }
}

function nextPageWatermark(from: RkTimestamp, pageMax: RkTimestamp): RkTimestamp | null {
  if (compareRkTimestamps(pageMax, from) <= 0) return null;
  const beforeMax = previousRkTimestampTick(pageMax);
  return compareRkTimestamps(beforeMax, from) > 0 ? beforeMax : pageMax;
}
