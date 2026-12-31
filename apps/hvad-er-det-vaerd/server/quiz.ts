import { ItemIdSchema, QuizIdSchema, TimestampSchema } from "../src/shared/api/contract.ts";
import type { Item, ItemId, Quiz, QuizChange, QuizTitle } from "../src/shared/api/contract.ts";
import { UserError } from "./errors.ts";

export function newQuiz(title: QuizTitle): Quiz {
  return {
    id: QuizIdSchema.parse(crypto.randomUUID()),
    title,
    createdAt: TimestampSchema.parse(Date.now()),
    items: [],
  };
}

function findItem(quiz: Quiz, itemId: ItemId): Item {
  const item = quiz.items.find(({ id }) => id === itemId);
  if (item === undefined) {
    throw new UserError("Tingen findes ikke i quizzen.", 404);
  }
  return item;
}

export function applyQuizChange(quiz: Quiz, change: QuizChange): Quiz {
  switch (change.type) {
    case "rename": {
      return { ...quiz, title: change.title };
    }
    case "add-item": {
      const item = { ...change.item, id: ItemIdSchema.parse(crypto.randomUUID()) };
      return { ...quiz, items: [...quiz.items, item] };
    }
    case "update-item": {
      const item = findItem(quiz, change.itemId);
      const { fields } = change;
      const updated: Item = {
        ...item,
        title: fields.title ?? item.title,
        description: fields.description ?? item.description,
        location: fields.location ?? item.location,
        price: fields.price ?? item.price,
        images: fields.images ?? item.images,
        video: fields.video === undefined ? item.video : fields.video,
        sideQuests: fields.sideQuests ?? item.sideQuests,
        mechanics: fields.mechanics ?? item.mechanics,
      };
      return { ...quiz, items: quiz.items.map((other) => (other === item ? updated : other)) };
    }
    case "remove-item": {
      const item = findItem(quiz, change.itemId);
      return { ...quiz, items: quiz.items.filter((other) => other !== item) };
    }
    case "move-item": {
      const item = findItem(quiz, change.itemId);
      const rest = quiz.items.filter((other) => other !== item);
      return { ...quiz, items: rest.toSpliced(change.position - 1, 0, item) };
    }
    default: {
      return change satisfies never;
    }
  }
}
