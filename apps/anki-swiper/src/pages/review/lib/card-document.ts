import { z } from "zod";
import {
  CardHtmlSchema,
  isRpcError,
  MediaFilenameSchema,
  type AnkiClient,
  type CardHtml,
  type MediaFile,
  type MediaFilename,
  type RenderedCard,
} from "@/shared/api";

const CardDocumentSchema = z.string().brand<"CardDocument">();
export type CardDocument = z.infer<typeof CardDocumentSchema>;

const DataUrlSchema = z.string().startsWith("data:").brand<"DataUrl">();
type DataUrl = z.infer<typeof DataUrlSchema>;

const MimeTypeSchema = z.string().min(1).brand<"MimeType">();
type MimeType = z.infer<typeof MimeTypeSchema>;

const AUDIO_PLACEHOLDER = /\[anki:play:[qa]:\d+\]/gu;
const TYPE_IN_FIELD = /\[\[type:.+?\]\]/gu;

const URL_SCHEME = /^[a-z][\d+.a-z-]*:/iu;

const FileExtensionSchema = z.string().brand<"FileExtension">();
type FileExtension = z.infer<typeof FileExtensionSchema>;

const MIME_TYPES = new Map<FileExtension, MimeType>(
  Object.entries({
    avif: "image/avif",
    bmp: "image/bmp",
    gif: "image/gif",
    ico: "image/x-icon",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    png: "image/png",
    svg: "image/svg+xml",
    tif: "image/tiff",
    tiff: "image/tiff",
    webp: "image/webp",
  }).map(([extension, type]) => [FileExtensionSchema.parse(extension), MimeTypeSchema.parse(type)]),
);
const FALLBACK_MIME_TYPE = MimeTypeSchema.parse("application/octet-stream");

const BASE_STYLE = [
  "html,body{margin:0}",
  "body{padding:16px;overflow-wrap:anywhere}",
  "body.card{box-sizing:border-box;max-width:100%}",
  "body.card img,body.card video,body.card table{max-width:100%;height:auto}",
  "body.card pre{white-space:pre-wrap}",
].join("");

function stripUnsupported(html: CardHtml): CardHtml {
  return CardHtmlSchema.parse(html.replaceAll(AUDIO_PLACEHOLDER, "").replaceAll(TYPE_IN_FIELD, ""));
}

function inertTemplate(html: CardHtml): HTMLTemplateElement {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template;
}

function stripObsidianLinks(template: HTMLTemplateElement): void {
  for (const link of template.content.querySelectorAll('a[href^="obsidian:" i]')) {
    let removed: Element = link;
    while (
      removed.parentElement !== null &&
      removed.parentElement.children.length === 1 &&
      removed.parentElement.textContent?.trim() === removed.textContent?.trim()
    ) {
      removed = removed.parentElement;
    }
    removed.remove();
  }
}

function localMediaName(image: HTMLImageElement): MediaFilename | null {
  const src = image.getAttribute("src");
  if (src === null || URL_SCHEME.test(src) || src.includes("/")) return null;
  const parsed = MediaFilenameSchema.safeParse(src);
  return parsed.success ? parsed.data : null;
}

function mimeTypeOf(filename: MediaFilename): MimeType {
  const extension = FileExtensionSchema.parse(filename.split(".").pop()?.toLowerCase() ?? "");
  return MIME_TYPES.get(extension) ?? FALLBACK_MIME_TYPE;
}

function toDataUrl(file: MediaFile): DataUrl {
  return DataUrlSchema.parse(`data:${mimeTypeOf(file.filename)};base64,${file.data}`);
}

function percentDecodedName(filename: MediaFilename): MediaFilename | null {
  try {
    const parsed = MediaFilenameSchema.safeParse(decodeURIComponent(filename));
    return parsed.success && parsed.data !== filename ? parsed.data : null;
  } catch {
    return null;
  }
}

function isMissingMedia(error: unknown): boolean {
  return isRpcError(error, "notFound") || isRpcError(error, "ioError");
}

async function fetchImage(client: AnkiClient, filename: MediaFilename): Promise<DataUrl | null> {
  try {
    return toDataUrl(await client.getMedia(filename));
  } catch (error) {
    if (!isMissingMedia(error)) throw error;
  }
  const alternative = percentDecodedName(filename);
  if (alternative === null) return null;
  try {
    return toDataUrl(await client.getMedia(alternative));
  } catch (error) {
    if (!isMissingMedia(error)) throw error;
    return null;
  }
}

function toDocument(body: CardHtml): CardDocument {
  const mobile = window.matchMedia("(pointer: coarse)").matches;
  return CardDocumentSchema.parse(
    `<!doctype html><html${mobile ? ' class="mobile"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${BASE_STYLE}</style></head><body class="card">${body}</body></html>`,
  );
}

export type CardDocuments = { question: CardDocument; answer: CardDocument };

export async function cardDocuments(
  client: AnkiClient,
  rendered: RenderedCard,
): Promise<CardDocuments> {
  const question = inertTemplate(stripUnsupported(rendered.questionHtml));
  const answer = inertTemplate(stripUnsupported(rendered.answerHtml));
  stripObsidianLinks(question);
  stripObsidianLinks(answer);
  const images = [question, answer].flatMap((side) =>
    Array.from(side.content.querySelectorAll("img")),
  );
  const names = new Set(images.flatMap((image) => localMediaName(image) ?? []));
  const urls = new Map(
    await Promise.all(
      [...names].map(async (name) => [name, await fetchImage(client, name)] as const),
    ),
  );
  for (const image of images) {
    const name = localMediaName(image);
    const url = name === null ? null : urls.get(name);
    if (url) image.setAttribute("src", url);
  }
  return {
    question: toDocument(CardHtmlSchema.parse(question.innerHTML)),
    answer: toDocument(CardHtmlSchema.parse(answer.innerHTML)),
  };
}
