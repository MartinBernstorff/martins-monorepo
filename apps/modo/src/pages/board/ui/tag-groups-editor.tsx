import { NO_COLOR, TAG_COLORS, newTagGroupId, newTagId } from "@martins-monorepo/modo-model";
import type { TagColor, TagGroup, TagGroupId, TagId } from "@martins-monorepo/modo-model";
import {
  DestructiveActionButton,
  HotkeyButton,
  Input,
  PickerPopover,
} from "@martins-monorepo/ui-lib";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { ArrowUpIcon, PlusIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { ReactNode } from "react";

import { FocusAtOnce } from "./focus-at-once.tsx";
import { TagDot } from "./tag-colors.tsx";

type TagDraft = { id: TagId; title: string; color: TagColor };
export type TagGroupDraft = { id: TagGroupId; title: string; tags: readonly TagDraft[] };

const MOVE_UP_HOTKEY = "Alt+ArrowUp";
const REMOVE_HOTKEY = "Alt+Shift+Backspace";

function movedUp<T extends { id: string }>(items: readonly T[], id: string): readonly T[] {
  const index = items.findIndex((item) => item.id === id);
  const [moving, above] = [items[index], items[index - 1]];
  return moving === undefined || above === undefined
    ? items
    : [...items.slice(0, index - 1), moving, above, ...items.slice(index + 1)];
}

function ColorButton({
  title,
  color,
  isActive,
  onChange,
}: {
  title: string;
  color: TagColor;
  isActive: boolean;
  onChange: (color: TagColor) => void;
}) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  return (
    <>
      <HotkeyButton
        type="button"
        size="icon"
        variant="ghost"
        hotkey="Alt+C"
        hotkeyEnabled={isActive}
        showHint={false}
        aria-label={`Color of ${title || "the tag"}: ${color}`}
        onClick={(event) => {
          setAnchor(event.currentTarget);
        }}
      >
        <TagDot color={color} />
      </HotkeyButton>
      <PickerPopover
        open={anchor !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setAnchor(null);
          }
        }}
        anchor={anchor}
        placeholder="Color…"
        numberHotkeys
        options={TAG_COLORS.map((value) => ({
          value,
          label: value,
          leading: <TagDot color={value} />,
        }))}
        selected={[color]}
        onPick={onChange}
      />
    </>
  );
}

function NameRow({
  leading,
  label,
  title,
  isFirst,
  isActive,
  isFresh,
  isSaved,
  consequence,
  onRename,
  onMoveUp,
  onRemove,
}: {
  leading?: ReactNode;
  label: string;
  title: string;
  isFirst: boolean;
  isActive: boolean;
  isFresh: boolean;
  isSaved: boolean;
  consequence: string;
  onRename: (title: string) => void;
  onMoveUp: () => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const removing = {
    type: "button",
    size: "icon",
    hotkey: REMOVE_HOTKEY,
    hotkeyEnabled: isActive,
    showHint: false,
    "aria-label": `Remove ${title || label}`,
  } as const;
  return (
    <div className="flex items-center gap-1">
      {leading}
      <Input
        ref={inputRef}
        aria-label={label}
        autoComplete="off"
        placeholder={label}
        value={title}
        onChange={(event) => {
          onRename(event.target.value);
        }}
      />
      <HotkeyButton
        type="button"
        size="icon"
        variant="ghost"
        hotkey={MOVE_UP_HOTKEY}
        hotkeyEnabled={isActive}
        showHint={false}
        disabled={isFirst}
        aria-label={`Move ${title || label} up`}
        onClick={onMoveUp}
      >
        <ArrowUpIcon />
      </HotkeyButton>
      {isSaved ? (
        <DestructiveActionButton
          {...removing}
          variant="destructive-ghost"
          confirmTitle={`Remove “${title}”?`}
          confirmDescription={consequence}
          confirmLabel="Remove"
          onConfirm={onRemove}
        >
          <XIcon />
        </DestructiveActionButton>
      ) : (
        <HotkeyButton {...removing} variant="destructive-ghost" onClick={onRemove}>
          <XIcon />
        </HotkeyButton>
      )}
      {isFresh ? <FocusAtOnce target={inputRef} /> : undefined}
    </div>
  );
}

export function TagGroupsEditor({
  saved,
  groups,
  onChange,
}: {
  saved: readonly TagGroup[];
  groups: readonly TagGroupDraft[];
  onChange: (groups: readonly TagGroupDraft[]) => void;
}) {
  const [activeId, setActiveId] = useState<TagGroupId | TagId | null>(null);
  const [freshId, setFreshId] = useState<TagGroupId | TagId | null>(null);
  const savedIds = new Set<string>(
    saved.flatMap(({ id, tags }) => [id, ...tags.map((tag) => tag.id)]),
  );
  const change = (id: TagGroupId, edit: Partial<Omit<TagGroupDraft, "id">>) => {
    onChange(groups.map((group) => (group.id === id ? { ...group, ...edit } : group)));
  };
  const changeTag = (id: TagId, edit: Partial<Omit<TagDraft, "id">>) => {
    onChange(
      groups.map((group) => ({
        ...group,
        tags: group.tags.map((tag) => (tag.id === id ? { ...tag, ...edit } : tag)),
      })),
    );
  };
  const rowFor = (id: TagGroupId | TagId, index: number) => ({
    isFirst: index === 0,
    isActive: activeId === id,
    isFresh: freshId === id,
    isSaved: savedIds.has(id),
  });

  return (
    <HotkeysProvider
      scope="tag-groups"
      defaultOptions={{ hotkey: { ignoreInputs: false, capture: true } }}
    >
      <div className="flex flex-col gap-2">
        {groups.map(({ id, title, tags }, index) => (
          <fieldset
            key={id}
            aria-label={title || "New group"}
            className="flex min-w-0 flex-col gap-1 rounded-lg border p-2"
          >
            <div
              onFocus={() => {
                setActiveId(id);
              }}
            >
              <NameRow
                {...rowFor(id, index)}
                label="Group name"
                title={title}
                consequence="Its tags disappear from every task when you save the settings."
                onRename={(next) => {
                  change(id, { title: next });
                }}
                onMoveUp={() => {
                  onChange(movedUp(groups, id));
                }}
                onRemove={() => {
                  onChange(groups.filter((group) => group.id !== id));
                }}
              />
            </div>
            {tags.map((tag, tagIndex) => (
              <div
                key={tag.id}
                className="ps-4"
                onFocus={() => {
                  setActiveId(tag.id);
                }}
              >
                <NameRow
                  {...rowFor(tag.id, tagIndex)}
                  leading={
                    <ColorButton
                      title={tag.title}
                      color={tag.color}
                      isActive={activeId === tag.id}
                      onChange={(color) => {
                        changeTag(tag.id, { color });
                      }}
                    />
                  }
                  label="Tag name"
                  title={tag.title}
                  consequence="It disappears from every task when you save the settings."
                  onRename={(next) => {
                    changeTag(tag.id, { title: next });
                  }}
                  onMoveUp={() => {
                    change(id, { tags: movedUp(tags, tag.id) });
                  }}
                  onRemove={() => {
                    change(id, { tags: tags.filter((other) => other.id !== tag.id) });
                  }}
                />
              </div>
            ))}
            <HotkeyButton
              type="button"
              size="sm"
              variant="ghost"
              className="ms-4 self-start"
              hotkey="Alt+T"
              hotkeyEnabled={activeId === id || tags.some((tag) => tag.id === activeId)}
              showHint={false}
              onClick={() => {
                const tag = { id: newTagId(), title: "", color: NO_COLOR };
                change(id, { tags: [...tags, tag] });
                setFreshId(tag.id);
              }}
            >
              <PlusIcon />
              Add tag
            </HotkeyButton>
          </fieldset>
        ))}
        <HotkeyButton
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          hotkey="Alt+G"
          onClick={() => {
            const group = {
              id: newTagGroupId(),
              title: "",
              tags: [{ id: newTagId(), title: "", color: NO_COLOR }],
            };
            onChange([...groups, group]);
            setFreshId(group.id);
          }}
        >
          <PlusIcon />
          Add tag group
        </HotkeyButton>
      </div>
    </HotkeysProvider>
  );
}
