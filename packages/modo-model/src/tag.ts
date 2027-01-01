import { z } from "zod";

const BETWEEN_TAGS = ",";
const BETWEEN_GROUPS = /[\n;]/u;
const AFTER_TITLE = ":";

export const TagIdSchema = z.uuid().brand<"TagId">();
export type TagId = z.infer<typeof TagIdSchema>;

export const TagGroupIdSchema = z.uuid().brand<"TagGroupId">();
export type TagGroupId = z.infer<typeof TagGroupIdSchema>;

export const TagTitleSchema = z
  .string()
  .trim()
  .regex(/^[^,;\n]+$/u)
  .brand<"TagTitle">();

export const TagGroupTitleSchema = z
  .string()
  .trim()
  .regex(/^[^:;\n]+$/u)
  .brand<"TagGroupTitle">();

export const TAG_COLORS = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
] as const;
export const TagColorSchema = z.enum(TAG_COLORS);
export type TagColor = z.infer<typeof TagColorSchema>;
export const NO_COLOR: TagColor = "gray";

export const TagSchema = z.object({
  id: TagIdSchema,
  title: TagTitleSchema,
  color: TagColorSchema.default(NO_COLOR),
});
export type Tag = z.infer<typeof TagSchema>;

export const TagGroupSchema = z.object({
  id: TagGroupIdSchema,
  title: TagGroupTitleSchema,
  tags: z.array(TagSchema).min(1),
});
export type TagGroup = z.infer<typeof TagGroupSchema>;

type Named = { readonly id: string; readonly title: string };

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const areDistinct = (items: readonly Named[]) =>
  items.every(
    ({ id, title }, index) =>
      items.findIndex((other) => other.id === id || sameText(other.title, title)) === index,
  );

const allTags = (groups: readonly TagGroup[]) => groups.flatMap(({ tags }) => tags);

export const TagGroupsSchema = z
  .array(TagGroupSchema)
  .refine((groups) => areDistinct(groups))
  .refine((groups) => areDistinct(allTags(groups)));

export const TagIdsSchema = z
  .array(TagIdSchema)
  .refine((tagIds) => new Set(tagIds).size === tagIds.length);

export const newTagId = () => TagIdSchema.parse(crypto.randomUUID());
export const newTagGroupId = () => TagGroupIdSchema.parse(crypto.randomUUID());

const parts = (text: string, separator: string | RegExp) =>
  text
    .split(separator)
    .map((part) => part.trim())
    .filter((part) => part !== "");

export const tagTexts = (text: string) => parts(text, BETWEEN_TAGS);

export const findTag = (groups: readonly TagGroup[], wanted: string) =>
  allTags(groups).find(({ id, title }) => id === wanted || sameText(title, wanted));

export function tagGroupsFromText(text: string, current: readonly TagGroup[]): TagGroup[] | null {
  const groups = parts(text, BETWEEN_GROUPS).map((line) => {
    const end = Math.max(line.indexOf(AFTER_TITLE), 0);
    const title = line.slice(0, end);
    return {
      id: current.find((group) => sameText(group.title, title))?.id ?? newTagGroupId(),
      title,
      tags: tagTexts(line.slice(end + 1)).map((tag) => {
        const known = findTag(current, tag);
        return { id: known?.id ?? newTagId(), title: tag, color: known?.color ?? NO_COLOR };
      }),
    };
  });
  return TagGroupsSchema.safeParse(groups).data ?? null;
}

export const tagGroupsToText = (groups: readonly TagGroup[]) =>
  groups
    .map(({ title, tags }) => {
      const titles = tags.map((tag) => tag.title).join(`${BETWEEN_TAGS} `);
      return `${title}${AFTER_TITLE} ${titles}`;
    })
    .join("\n");

const holds = ({ tags }: TagGroup, tagId: TagId) => tags.some(({ id }) => id === tagId);

export const tagsOf = (groups: readonly TagGroup[], tagIds: readonly TagId[]) =>
  allTags(groups).filter(({ id }) => tagIds.includes(id));

export function chooseInGroup(
  group: TagGroup,
  tagIds: readonly TagId[],
  tagId: TagId | null,
): TagId[] {
  const others = tagIds.filter((other) => !holds(group, other));
  return tagId === null ? others : [...others, tagId];
}

export const groupWithSeveral = (groups: readonly TagGroup[], tagIds: readonly TagId[]) =>
  groups.find((group) => tagsOf([group], tagIds).length > 1);
