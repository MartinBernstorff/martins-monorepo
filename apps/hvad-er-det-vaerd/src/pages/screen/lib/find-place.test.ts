import { expect, test } from "vitest";

import { LocationSchema } from "../../../shared/api/index.ts";
import { findPlace } from "./find-place.ts";

const find = (text: string) => findPlace(LocationSchema.parse(text));

test("places postcodes on the map", () => {
  expect(find("6700 Esbjerg")).toStrictEqual({
    x: expect.closeTo(11, -1),
    y: expect.closeTo(58, -1),
  });
  expect(find("3700 Rønne")).toStrictEqual({
    x: expect.closeTo(93, -1),
    y: expect.closeTo(66, -1),
  });
});

test.each(["", "Hornslet", "0000 Ingensteder"])("%j has no place on the map", (text) => {
  expect(find(text)).toBeNull();
});
