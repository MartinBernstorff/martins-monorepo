import { z } from "zod";
import type { CardHtml } from "@/shared/api";

const ObsidianUrlSchema = z
  .string()
  .regex(/^obsidian:\/\/\S+$/iu)
  .brand<"ObsidianUrl">();
export type ObsidianUrl = z.infer<typeof ObsidianUrlSchema>;

const OBSIDIAN_URL_IN_TEXT = /obsidian:\/\/[^\s"'<>]+/iu;

export function obsidianUrlIn(html: CardHtml): ObsidianUrl | null {
  const template = document.createElement("template");
  template.innerHTML = html;
  const content = template.content;
  const hrefs = Array.from(content.querySelectorAll("a[href]"), (link) =>
    link.getAttribute("href"),
  );
  const candidates = [...hrefs, content.textContent?.match(OBSIDIAN_URL_IN_TEXT)?.[0] ?? null];
  for (const candidate of candidates) {
    const parsed = ObsidianUrlSchema.safeParse(candidate?.trim());
    if (parsed.success) return parsed.data;
  }
  return null;
}
