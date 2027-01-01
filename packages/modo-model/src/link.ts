import { z } from "zod";

const UNSAFE_PROTOCOLS = new Set(["javascript:", "data:", "vbscript:"]);
const SCHEME = /^[a-z][a-z\d+-]*:(?!\d)/iu;
const NOT_IN_FILENAMES = /[\s\p{Cc}*"\\/<>:|?#^[\]]+/gu;
const LONGEST_FILENAME_IN_BYTES = 200;
const EXAMPLE_TASK = { id: "00000000-0000-4000-8000-000000000000", title: "title" };

type LinkedTask = { readonly id: string; readonly title: string };

function isSafeUrl(text: string) {
  return URL.canParse(text) && !UNSAFE_PROTOCOLS.has(new URL(text).protocol);
}

function shorten(text: string) {
  const { read } = new TextEncoder().encodeInto(text, new Uint8Array(LONGEST_FILENAME_IN_BYTES));
  return text.slice(0, read);
}

function filenameOf(title: string) {
  const allowed = title.replaceAll(NOT_IN_FILENAMES, " ").replace(/^[\s.]+/u, "");
  const filename = shorten(allowed).replace(/[\s.]+$/u, "");
  return filename === "" ? "Untitled" : filename;
}

function fillPattern(pattern: string, { id, title }: LinkedTask) {
  return pattern
    .replaceAll("{id}", () => encodeURIComponent(id))
    .replaceAll("{title}", () => encodeURIComponent(title))
    .replaceAll("{filename}", () => encodeURIComponent(filenameOf(title)));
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
    (pattern) => pattern === "" || isSafeUrl(fillPattern(pattern, EXAMPLE_TASK)),
    "This is not a link that can be opened",
  )
  .brand<"UrlPattern">();
export type UrlPattern = z.infer<typeof UrlPatternSchema>;

export function withScheme(text: string) {
  const trimmed = text.trim();
  return trimmed === "" || SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function taskDestination(
  task: LinkedTask & { readonly link: TaskLink | null },
  pattern: UrlPattern,
): TaskLink | null {
  if (task.link !== null) {
    return task.link;
  }
  return TaskLinkSchema.safeParse(fillPattern(pattern, task)).data ?? null;
}
