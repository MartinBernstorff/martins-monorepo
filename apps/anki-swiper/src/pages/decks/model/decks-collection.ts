import { createCollection } from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { toast } from "sonner";
import {
  createAnkiClient,
  isBlockingFailure,
  queryClient,
  type AnkiConnection,
  type Deck,
  type DeckCounts,
} from "@/shared/api";

export type DeckWithCounts = { deck: Deck; counts: DeckCounts | null };

async function fetchDecks(connection: AnkiConnection): Promise<DeckWithCounts[]> {
  const client = createAnkiClient(connection);
  const decks = await client.listDecks();
  const counts = await client.getDeckCountsMany(decks.map((deck) => deck.id));
  return decks.map((deck, index) => {
    const item = counts[index];
    return { deck, counts: item?.ok === true ? item.value : null };
  });
}

function createDecksCollection(connection: AnkiConnection) {
  return createCollection(
    queryCollectionOptions({
      queryKey: ["decks", connection.address, connection.apiKey],
      queryClient,
      getKey: ({ deck }: DeckWithCounts) => deck.id,
      retry: false,
      queryFn: async (): Promise<DeckWithCounts[]> => {
        try {
          return await fetchDecks(connection);
        } catch (error) {
          if (!isBlockingFailure(error) && error instanceof Error) toast.error(error.message);
          throw error;
        }
      },
    }),
  );
}

type DecksCollection = ReturnType<typeof createDecksCollection>;

let current: { connection: AnkiConnection; collection: DecksCollection } | null = null;

export function decksCollection(connection: AnkiConnection): DecksCollection {
  if (
    current?.connection.address === connection.address &&
    current.connection.apiKey === connection.apiKey
  )
    return current.collection;
  discardDecksCollection();
  current = { connection, collection: createDecksCollection(connection) };
  return current.collection;
}

export function discardDecksCollection(): void {
  if (current) void current.collection.cleanup();
  current = null;
}
