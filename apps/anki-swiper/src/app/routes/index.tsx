import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ReviewPage } from "@/pages/review";
import { CardsPerTurnSchema, DeckIdSchema, MixIdSchema } from "@/shared/api";

const DeckIdParamSchema = z.preprocess(
  (value) => (typeof value === "number" ? String(value) : value),
  DeckIdSchema,
);

const ReviewSearchSchema = z.object({
  deck: DeckIdParamSchema.optional(),
  mix: MixIdSchema.optional(),
  decks: z.array(DeckIdParamSchema).min(1).optional(),
  turns: z.array(CardsPerTurnSchema).optional(),
});

export const Route = createFileRoute("/")({
  validateSearch: ReviewSearchSchema,
  codeSplitGroupings: [],
  component: ReviewRoute,
});

function ReviewRoute() {
  return <ReviewPage request={Route.useSearch()} />;
}
