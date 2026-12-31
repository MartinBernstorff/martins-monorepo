import { z } from "zod";

import {
  DescriptionSchema,
  ItemTitleSchema,
  KronerSchema,
  ListingUrlSchema,
  LocationSchema,
  MAX_ITEM_IMAGES,
  SearchHitSchema,
} from "../src/shared/api/contract.ts";
import type { ListingUrl, SearchHit, SearchQuery } from "../src/shared/api/contract.ts";
import { UserError } from "./errors.ts";

const ORIGIN = "https://www.dba.dk";
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; quiz)", "Accept-Language": "da" };
const JSON_LD = /<script type="application\/ld\+json"[^>]*>(?<json>[\s\S]*?)<\/script>/gu;
const LISTING_PATH = /^\/(?:recommerce\/forsale|mobility)\/item\/\d+/u;
const GALLERY_IMAGE =
  /https:\/\/images\.dbastatic\.dk\/dynamic\/(?:1600w|1280w)\/(?<path>[\w/.-]+)/gu;
const ADDRESS = /data-testid="object-address"[^>]*>(?<address>[^<]*)</u;
const MAP_LINK = /google\.com\/maps\/search\/\?api=1&amp;query=(?<query>[^"]*)/u;
const POSTCODE_AND_TOWN = /\d{4} [^,\d]+$/u;
const FULL_TITLE = /<h1[^>]*>(?<title>[^<]+)</u;
const FULL_DESCRIPTION =
  /data-testid="(?:description|expandable-section)"[\s\S]*?whitespace-pre-wrap[^"]*">(?<html>[\s\S]*?)<\/div>/u;
const CONTACT_DETAILS =
  /[\w.+-]+@[\w-]+\.[\w.]+|(?:\+45[ ]?)?(?<!\d)\d{2}[ ]?\d{2}[ ]?\d{2}[ ]?\d{2}(?!\d)/gu;

const PriceSchema = z.coerce.number().transform(Math.round).pipe(KronerSchema);
const ImageUrlSchema = z.union([
  z.string(),
  z.object({ contentUrl: z.string() }).transform(({ contentUrl }) => contentUrl),
]);
const ProductSchema = z.object({
  "@type": z.literal("Product"),
  name: z.string(),
  description: z.string().default(""),
  image: z
    .union([ImageUrlSchema, z.array(ImageUrlSchema).transform((all) => all[0])])
    .transform((url) => url?.replace("/dynamic/default/", "/dynamic/1280w/"))
    .optional(),
  url: z.string(),
  offers: z.object({ price: PriceSchema, priceCurrency: z.literal("DKK") }),
});
const SearchPageSchema = z.object({
  mainEntity: z.object({ itemListElement: z.array(z.object({ item: z.unknown() })) }),
});

function structuredData(html: string): unknown[] {
  return Array.from(html.matchAll(JSON_LD), (match) => {
    try {
      const parsed: unknown = JSON.parse(match.groups?.["json"] ?? "");
      return parsed;
    } catch {
      return null;
    }
  });
}

function decodeEntities(text: string) {
  return text
    .replaceAll(/&#x(?<hex>[\da-f]+);/giu, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function readableText(html: string) {
  return decodeEntities(
    html.replaceAll(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gu, "\n").replaceAll(/<[^>]*>/gu, ""),
  )
    .replaceAll(/[^\S\n]+\n/gu, "\n")
    .replaceAll(/\n{3,}/gu, "\n\n")
    .trim();
}

export function listingUrl(text: string): ListingUrl {
  const url = URL.canParse(text) ? new URL(text) : null;
  const path = url === null ? undefined : LISTING_PATH.exec(url.pathname)?.[0];
  if (url === null || path === undefined || !/^(?:www\.)?dba\.dk$/u.test(url.hostname)) {
    throw new UserError("Det er ikke et link til en annonce på DBA.");
  }
  return ListingUrlSchema.parse(`${ORIGIN}${path}`);
}

export function parseListing(html: string) {
  const product = structuredData(html)
    .map((data) => ProductSchema.safeParse(data))
    .find(({ success }) => success)?.data;
  if (product === undefined) {
    throw new UserError("Annoncen har ingen pris i kroner, eller den er fjernet.", 422);
  }
  const gallery = Array.from(
    html.matchAll(GALLERY_IMAGE),
    (match) => `https://images.dbastatic.dk/dynamic/1280w/${match.groups?.["path"] ?? ""}`,
  );
  const images = new Set([...(product.image === undefined ? [] : [product.image]), ...gallery]);
  const title = FULL_TITLE.exec(html)?.groups?.["title"] ?? product.name;
  const description = FULL_DESCRIPTION.exec(html)?.groups?.["html"] ?? product.description;
  const mapped = decodeURIComponent(MAP_LINK.exec(html)?.groups?.["query"] ?? "");
  const address = decodeEntities(ADDRESS.exec(html)?.groups?.["address"] ?? mapped).trim();
  return {
    title: ItemTitleSchema.parse(decodeEntities(title).slice(0, 200)),
    description: DescriptionSchema.parse(
      readableText(description).replaceAll(CONTACT_DETAILS, "[fjernet]").slice(0, 5000),
    ),
    location: LocationSchema.parse((POSTCODE_AND_TOWN.exec(address)?.[0] ?? "").slice(0, 100)),
    price: product.offers.price,
    imageUrls: [...images].slice(0, MAX_ITEM_IMAGES),
  };
}

export function parseSearch(html: string): SearchHit[] {
  const page = structuredData(html)
    .map((data) => SearchPageSchema.safeParse(data))
    .find(({ success }) => success)?.data;
  return (page?.mainEntity.itemListElement ?? []).flatMap(({ item }) => {
    const product = ProductSchema.safeParse(item);
    if (!product.success) {
      return [];
    }
    const hit = SearchHitSchema.safeParse({
      title: decodeEntities(product.data.name),
      price: product.data.offers.price,
      url: product.data.url,
      thumbnail: product.data.image?.replace("/dynamic/1280w/", "/dynamic/320w/") ?? null,
    });
    return hit.success ? [hit.data] : [];
  });
}

async function fetchPage(url: string) {
  const response = await fetch(url, { headers: HEADERS });
  if (!response.ok) {
    throw new UserError(`DBA svarede med fejl ${response.status}.`, 502);
  }
  return response.text();
}

export async function fetchListing(url: ListingUrl) {
  return parseListing(await fetchPage(url));
}

export async function searchDba(query: SearchQuery) {
  return parseSearch(
    await fetchPage(`${ORIGIN}/recommerce/forsale/search?q=${encodeURIComponent(query)}`),
  );
}

export async function fetchImage(url: string) {
  if (new URL(url).hostname !== "images.dbastatic.dk") {
    return null;
  }
  const response = await fetch(url, { headers: HEADERS });
  return response.ok
    ? { type: response.headers.get("Content-Type") ?? "", bytes: await response.arrayBuffer() }
    : null;
}
