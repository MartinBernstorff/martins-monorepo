import { z } from "zod";
import type { Photo } from "../model/recipe";

export const ObjectUrlSchema = z.string().startsWith("blob:").brand<"ObjectUrl">();
export type ObjectUrl = z.infer<typeof ObjectUrlSchema>;

const urls = new WeakMap<Photo, ObjectUrl>();

export function photoUrl(photo: Photo): ObjectUrl {
  const existing = urls.get(photo);
  if (existing) return existing;
  const created = ObjectUrlSchema.parse(URL.createObjectURL(photo));
  urls.set(photo, created);
  return created;
}
