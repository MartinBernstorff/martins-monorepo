import { z } from "zod";

const UNSAFE_PROTOCOLS = new Set(["javascript:", "data:", "vbscript:"]);
const SCHEME = /^[a-z][a-z\d+-]*:(?!\d)/iu;
const TITLE_PLACEHOLDER = "{title}";

function isSafeUrl(text: string) {
  return URL.canParse(text) && !UNSAFE_PROTOCOLS.has(new URL(text).protocol);
}

function fillTitle(pattern: string, title: string) {
  return pattern.replaceAll(TITLE_PLACEHOLDER, () => encodeURIComponent(title));
}

export const TaskLinkSchema = z
  .string()
  .trim()
  .refine(isSafeUrl, "This is not a link that can be opened")
  .brand<"TaskLink">();
export type TaskLink = z.infer<typeof TaskLinkSchema>;

export const UrlPatternSchema = z
  .string()
  .trim()
  .refine(
    (pattern) => pattern === "" || isSafeUrl(fillTitle(pattern, "title")),
    "This is not a link that can be opened",
  )
  .brand<"UrlPattern">();
export type UrlPattern = z.infer<typeof UrlPatternSchema>;

export function withScheme(text: string) {
  const trimmed = text.trim();
  return trimmed === "" || SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function taskDestination(
  task: { readonly title: string; readonly link: TaskLink | null },
  pattern: UrlPattern,
): TaskLink | null {
  if (task.link !== null) {
    return task.link;
  }
  return TaskLinkSchema.safeParse(fillTitle(pattern, task.title)).data ?? null;
}
