import { z } from "zod";

export const DisplayTextSchema = z.string().brand<"DisplayText">();
export type DisplayText = z.infer<typeof DisplayTextSchema>;
