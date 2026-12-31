import { expect, test } from "vitest";

import { listingUrl, parseListing, parseSearch } from "./dba.ts";

const product = {
  "@type": "Product",
  name: "Lampe &amp; skærm",
  description: "Flot lampe. Ring 12 34 56 78 eller skriv til a@b.dk",
  image: "https://images.dbastatic.dk/dynamic/1280w/item/1/aa-1",
  url: "https://www.dba.dk/recommerce/forsale/item/1",
  offers: { "@type": "Offer", price: "500", priceCurrency: "DKK" },
};
const ldJson = (data: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

test("reads a listing without contact details or duplicate photos", () => {
  const html = `${ldJson(product)}
    <img src="https://images.dbastatic.dk/dynamic/1600w/item/1/aa-1">
    <img src="https://images.dbastatic.dk/dynamic/1600w/item/1/bb-2">
    <span data-testid="object-address">2630 Taastrup</span>`;
  expect(parseListing(html)).toStrictEqual({
    title: "Lampe & skærm",
    description: "Flot lampe. Ring [fjernet] eller skriv til [fjernet]",
    location: "2630 Taastrup",
    price: 500,
    imageUrls: [
      "https://images.dbastatic.dk/dynamic/1280w/item/1/aa-1",
      "https://images.dbastatic.dk/dynamic/1280w/item/1/bb-2",
    ],
  });
});

test("a listing without a price is refused", () => {
  expect(() => parseListing(ldJson({ ...product, offers: { price: "0" } }))).toThrow("pris");
});

test("search skips things without a price", () => {
  const html = ldJson({
    mainEntity: { itemListElement: [{ item: product }, { item: { ...product, offers: null } }] },
  });
  expect(parseSearch(html)).toHaveLength(1);
});

test("only dba.dk listings are fetched", () => {
  expect(listingUrl("https://www.dba.dk/recommerce/forsale/item/42?x=1")).toBe(
    "https://www.dba.dk/recommerce/forsale/item/42",
  );
  expect(() => listingUrl("https://dba.dk.evil.example/recommerce/forsale/item/42")).toThrow("DBA");
  expect(() => listingUrl("lampe")).toThrow("DBA");
});

test("prefers the page's full title and text over the shortened structured data", () => {
  const html = `${ldJson(product)}
    <h1 class="x" data-testid="object-title">Lampe &amp; skærm, komplet</h1>
    <section data-testid="description"><div class="a"><div class="whitespace-pre-wrap"><p>Flot </p><p> </p><p>Fra 00&#x27;erne</p></div></div><div>Vis mere</div></section>`;
  expect(parseListing(html)).toMatchObject({
    title: "Lampe & skærm, komplet",
    description: "Flot\n\nFra 00'erne",
  });
});

test("keeps the seller's street out of the location", () => {
  const html = `${ldJson(product)}<span data-testid="object-address">Testvej 53, 8543 Hornslet</span>`;
  expect(parseListing(html).location).toBe("8543 Hornslet");
});

test("reads boats and vehicles, whose pages are laid out differently", () => {
  const image = {
    "@type": "ImageObject",
    contentUrl: "https://images.dbastatic.dk/dynamic/default/item/2/aa.jpg",
  };
  const html = `${ldJson({ ...product, image: [image] })}
    <a href="https://www.google.com/maps/search/?api=1&amp;query=Marselisborg%2C%208000%20Aarhus%20C">Kort</a>
    <h1 class="t1">Isbryder fra 1896</h1>
    <img src="https://images.dbastatic.dk/dynamic/1280w/item/2/aa.jpg">
    <img src="https://images.dbastatic.dk/dynamic/1280w/item/2/bb">
    <section data-testid="expandable-section" class="a"><div class="whitespace-pre-wrap mb-8">Flot<br>båd</div></section>`;
  expect(parseListing(html)).toStrictEqual({
    title: "Isbryder fra 1896",
    description: "Flot\nbåd",
    location: "8000 Aarhus C",
    price: 500,
    imageUrls: [
      "https://images.dbastatic.dk/dynamic/1280w/item/2/aa.jpg",
      "https://images.dbastatic.dk/dynamic/1280w/item/2/bb",
    ],
  });
  expect(listingUrl("https://www.dba.dk/mobility/item/42?x=1")).toBe(
    "https://www.dba.dk/mobility/item/42",
  );
});
