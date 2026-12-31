import { expect, test } from "vitest";

import { ItemSchema } from "../../../shared/api/index.ts";
import { mentionsAnswer, mentionsPrice } from "./mentions-price.ts";

const item = (description: string) =>
  ItemSchema.parse({
    id: "7f0c5a52-3c5e-4c51-9f7e-0a4a3cf0a001",
    title: "Sofa",
    description,
    location: "",
    price: 1500,
    images: [],
    video: null,
    sourceUrl: null,
  });

test.each(["Sælges for 1500 kr", "Pris: 1.500,-", "kun 1 500"])("spots %s", (text) => {
  expect(mentionsPrice(item(text))).toBe(true);
});

test.each(["Nypris 11500", "Model 15000", "Fin sofa"])("ignores %s", (text) => {
  expect(mentionsPrice(item(text))).toBe(false);
});

test("spots a side quest's answer", () => {
  const boat = ItemSchema.parse({
    ...item("Husbåd på 62,5 m2"),
    mechanics: [],
    sideQuests: [
      { id: "7f0c5a52-3c5e-4c51-9f7e-0a4a3cf0a002", question: "Areal?", unit: "m²", answer: 62.5 },
    ],
  });
  expect(mentionsAnswer(boat)).toBe(true);
  expect(mentionsAnswer({ ...boat, description: item("Husbåd").description })).toBe(false);
});
