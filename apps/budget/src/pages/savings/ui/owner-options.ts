import { OWNER_LABELS, OwnerSchema } from "../../../entities/budget/index.ts";

export const OWNER_OPTIONS = OwnerSchema.options.map((owner) => ({
  value: owner,
  label: OWNER_LABELS[owner],
}));
