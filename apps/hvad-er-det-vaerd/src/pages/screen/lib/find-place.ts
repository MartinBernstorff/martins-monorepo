import { z } from "zod";

import type { LiveGame } from "../../../shared/api/index.ts";
import denmark from "./denmark.json";

const PlacesSchema = z.record(z.string(), z.tuple([z.number(), z.number()]));
const places = PlacesSchema.parse(denmark.postcodes);

export const denmarkOutline = denmark.outline;

export function findPlace(location: NonNullable<LiveGame["item"]>["location"]) {
  const postcode = /\b\d{4}\b/u.exec(location)?.[0] ?? "";
  const place = places[postcode];
  return place === undefined ? null : { x: place[0], y: place[1] };
}
