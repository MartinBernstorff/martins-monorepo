import {
  DestructiveActionButton,
  HotkeyButton,
  Input,
  MoneyField,
  Textarea,
} from "@martins-monorepo/ui-lib";
import { useRef } from "react";

import {
  ItemFieldsSchema,
  MAX_ITEM_IMAGES,
  VideoLinkSchema,
  imageUrl,
  useHostData,
} from "../../../shared/api/index.ts";
import type { ImageId, Item, Quiz, QuizChange } from "../../../shared/api/index.ts";
import { usePending } from "../../../shared/lib/index.ts";
import { ErrorText } from "../../../shared/ui/index.ts";
import { mentionsAnswer, mentionsPrice } from "../lib/mentions-price.ts";
import { shrinkImage } from "../lib/shrink-image.ts";
import { Mechanics } from "./mechanics.tsx";
import { SideQuests } from "./side-quests.tsx";

export function ItemForm({ quiz, item }: { quiz: Quiz; item: Item }) {
  const { api, changeQuiz } = useHostData();
  const { error, isPending, run } = usePending();
  const fileInput = useRef<HTMLInputElement>(null);
  const position = quiz.items.findIndex(({ id }) => id === item.id) + 1;

  const change = (quizChange: QuizChange) => {
    run(() => changeQuiz(quiz.id, quizChange));
  };
  const save = (fields: Record<string, unknown>) => {
    run(async () => {
      const parsed = ItemFieldsSchema.safeParse(fields);
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Ugyldig værdi.");
      }
      await changeQuiz(quiz.id, { type: "update-item", itemId: item.id, fields: parsed.data });
    });
  };
  const saveText = (field: "title" | "description" | "location", value: string) => {
    if (value !== item[field]) {
      save({ [field]: value });
    }
  };
  const saveVideo = (link: string) => {
    run(async () => {
      const video = link.trim() === "" ? null : VideoLinkSchema.safeParse(link);
      if (video?.success === false) {
        throw new Error(video.error.issues[0]?.message ?? "Ugyldigt link.");
      }
      const fields = { video: video?.data ?? null };
      if (fields.video !== item.video) {
        await changeQuiz(quiz.id, { type: "update-item", itemId: item.id, fields });
      }
    });
  };
  const makeFirst = (image: ImageId) => {
    save({ images: [image, ...item.images.filter((other) => other !== image)] });
  };
  const upload = (files: readonly File[]) => {
    run(async () => {
      const uploaded = await Promise.all(
        files.map(async (file) => api.uploadImage(await shrinkImage(file))),
      );
      await changeQuiz(quiz.id, {
        type: "update-item",
        itemId: item.id,
        fields: { images: [...item.images, ...uploaded].slice(0, MAX_ITEM_IMAGES) },
      });
    });
  };

  return (
    <section className="flex flex-col gap-3 rounded-xl bg-card p-4">
      <p className="min-h-6 text-warning-foreground">
        {mentionsPrice(item) ? "Teksten nævner prisen. " : ""}
        {mentionsAnswer(item) ? "Teksten nævner svaret på en sidequest." : ""}
      </p>
      <label htmlFor="title">Titel</label>
      <Input
        id="title"
        nativeInput
        key={`title:${item.title}`}
        defaultValue={item.title}
        onBlur={(event) => {
          saveText("title", event.target.value);
        }}
      />
      <div className="flex gap-3 *:flex-1">
        <div>
          <label htmlFor="price">Pris i kroner</label>
          <MoneyField
            id="price"
            value={item.price}
            onValueChange={(price) => {
              save({ price });
            }}
          />
        </div>
        <div>
          <label htmlFor="location">Sted</label>
          <Input
            id="location"
            nativeInput
            key={`location:${item.location}`}
            defaultValue={item.location}
            onBlur={(event) => {
              saveText("location", event.target.value);
            }}
          />
        </div>
      </div>
      <label htmlFor="description">Tekst</label>
      <Textarea
        id="description"
        key={`description:${item.description}`}
        defaultValue={item.description}
        rows={7}
        onBlur={(event) => {
          saveText("description", event.target.value);
        }}
      />
      <label htmlFor="video">Video (YouTube-link), som du kan afspille på storskærmen</label>
      <Input
        id="video"
        nativeInput
        key={`video:${item.video ?? ""}`}
        defaultValue={item.video === null ? "" : `https://youtu.be/${item.video}`}
        placeholder="https://youtu.be/…"
        onBlur={(event) => {
          saveVideo(event.target.value);
        }}
      />
      <Mechanics
        chosen={item.mechanics}
        unlockedEarlier={
          new Set(quiz.items.slice(0, position - 1).flatMap(({ mechanics }) => mechanics))
        }
        disabled={isPending}
        onChange={(mechanics) => {
          save({ mechanics });
        }}
      />
      <SideQuests
        quests={item.sideQuests}
        disabled={isPending}
        onChange={(sideQuests) => {
          save({ sideQuests });
        }}
      />
      <div className="grid grid-cols-3 gap-3">
        {item.images.map((image, index) => (
          <figure key={image} className="flex flex-col gap-1">
            <img
              src={imageUrl(image)}
              alt={`Billede ${index + 1}`}
              className="aspect-square w-full rounded-lg bg-muted object-contain"
            />
            <HotkeyButton
              hotkey="Mod+1"
              hotkeyEnabled={false}
              size="xs"
              variant="ghost"
              disabled={isPending || index === 0}
              onClick={() => {
                makeFirst(image);
              }}
            >
              {index === 0 ? "Vises først" : "Vis først"}
            </HotkeyButton>
            <DestructiveActionButton
              hotkey="Mod+1"
              hotkeyEnabled={false}
              size="xs"
              variant="destructive-ghost"
              disabled={isPending}
              confirmTitle="Fjern billedet?"
              confirmDescription="Billedet bliver fjernet fra tingen."
              confirmLabel="Fjern billedet"
              onConfirm={() => {
                save({ images: item.images.filter((other) => other !== image) });
              }}
            >
              Fjern
            </DestructiveActionButton>
          </figure>
        ))}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Vælg billeder"
        onChange={(event) => {
          upload([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-2">
        <HotkeyButton
          hotkey="B"
          variant="outline"
          disabled={isPending || item.images.length >= MAX_ITEM_IMAGES}
          onClick={() => {
            fileInput.current?.click();
          }}
        >
          Tilføj billeder
        </HotkeyButton>
        <HotkeyButton
          hotkey="Alt+ArrowUp"
          variant="outline"
          disabled={isPending || position <= 1}
          onClick={() => {
            change({ type: "move-item", itemId: item.id, position: position - 1 });
          }}
        >
          Flyt op
        </HotkeyButton>
        <HotkeyButton
          hotkey="Alt+ArrowDown"
          variant="outline"
          disabled={isPending || position >= quiz.items.length}
          onClick={() => {
            change({ type: "move-item", itemId: item.id, position: position + 1 });
          }}
        >
          Flyt ned
        </HotkeyButton>
        <DestructiveActionButton
          hotkey="Alt+Backspace"
          disabled={isPending}
          confirmTitle={`Fjern ${item.title}?`}
          confirmDescription="Tingen bliver slettet fra quizzen. Det kan ikke fortrydes."
          confirmLabel="Fjern tingen"
          onConfirm={() => {
            change({ type: "remove-item", itemId: item.id });
          }}
        >
          Fjern tingen
        </DestructiveActionButton>
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
