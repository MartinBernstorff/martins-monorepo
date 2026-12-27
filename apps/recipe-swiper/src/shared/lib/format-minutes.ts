import type { Minutes } from "@/shared/api";
import { DisplayTextSchema, type DisplayText } from "./display-text";

export function formatMinutes(minutes: Minutes): DisplayText {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return DisplayTextSchema.parse(`${rest} min`);
  return DisplayTextSchema.parse(rest === 0 ? `${hours} h` : `${hours} h ${rest} min`);
}
