import { z } from "zod";

export const DecisionSchema = z.enum(["yes", "no"]);
export type Decision = z.infer<typeof DecisionSchema>;
