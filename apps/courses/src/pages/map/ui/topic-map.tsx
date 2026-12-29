import { useHotkey } from "@tanstack/react-hotkeys";
import { pathTo, standing } from "@martins-monorepo/course-format";
import type { Topic, TopicId, TopicStanding } from "@martins-monorepo/course-format";
import {
  Button,
  ContextMenu,
  ContextMenuSeparator,
  ContextMenuTrigger,
  HotkeyButton,
  HotkeyContextMenuItem,
  HotkeyContextMenuPopup,
  cn,
} from "@martins-monorepo/ui-lib";
import { ReactFlow, ReactFlowProvider, useReactFlow } from "@xyflow/react";
import type { Node, NodeProps } from "@xyflow/react";
import { Fragment, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { topicActions } from "../model/actions.ts";
import type { TopicAction } from "../model/actions.ts";
import { layoutMap, neighbour } from "../model/layout.ts";
import type { Direction, Edge, MapLayout } from "../model/layout.ts";
import { MAP_CONTROL } from "./map-control.ts";

const COLUMN_WIDTH = 188;
const ROW_HEIGHT = 112;
const NODE_WIDTH = 172;
const NODE_HEIGHT = 64;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 2;
const MOVE_MS = 200;
const START = { x: 0, y: 0, zoom: 0.9 };
const SELECTION_HEIGHT = 0.3;
const WHOLE_MAP_PADDING = { x: "16px", top: "56px", bottom: "56px" } as const;
const PATHS_ID = "paths";

const LOOKS: Record<TopicStanding, { label: string; className: string }> = {
  known: { label: "Mastered", className: "border-input bg-card hover:bg-accent" },
  edge: {
    label: "Just learnt",
    className: "border-2 border-success bg-success/10 hover:bg-success/16",
  },
  ready: {
    label: "Ready",
    className: "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
  },
  next: { label: "Next", className: "border-primary bg-card hover:bg-accent" },
  far: {
    label: "",
    className: "border-dashed border-input bg-transparent text-muted-foreground hover:bg-accent",
  },
};

type TopicNode = Node<
  {
    topic: Topic;
    label: string;
    look: string;
    isSelected: boolean;
    foldedCount: number;
    isOpened: boolean;
    actions: readonly TopicAction[];
    onSelect: (topicId: TopicId) => void;
    onAction: (action: TopicAction["id"], topic: Topic) => void;
    onMenuOpenChange: (isOpen: boolean) => void;
    onToggle: (topicId: TopicId) => void;
  },
  "topic"
>;
type PathsNode = Node<{ layout: MapLayout<Topic>; onPath: ReadonlySet<TopicId> }, "paths">;

const NODE_TYPES = { topic: TopicBox, paths: Paths };

function edgePath({ points }: Edge) {
  return points
    .slice(1)
    .map((point, index) => {
      const from = points[index] ?? point;
      const startX = from.x * COLUMN_WIDTH;
      const endX = point.x * COLUMN_WIDTH;
      const startY = from.row * ROW_HEIGHT + NODE_HEIGHT;
      const endY = point.row * ROW_HEIGHT;
      const middle = (startY + endY) / 2;
      const through = point.passes ? `V${endY + NODE_HEIGHT}` : "";
      return `M${startX},${startY}C${startX},${middle} ${endX},${middle} ${endX},${endY}${through}`;
    })
    .join("");
}

function nodeLabel(topic: Topic, topics: readonly Topic[]) {
  if (topic.lesson === "writing") {
    return "Writing…";
  }
  if (topic.lesson === "failed") {
    return "Not written";
  }
  return topic.goal ? "Goal" : LOOKS[standing(topic, topics)].label;
}

function TopicBox({ data }: NodeProps<TopicNode>) {
  const { topic, label, look, isSelected, actions, onSelect, onAction, onMenuOpenChange } = data;
  return (
    <>
      <ContextMenu
        disabled={actions.length === 0}
        onOpenChange={(isOpen) => {
          onMenuOpenChange(isOpen);
          if (isOpen) {
            onSelect(topic.id);
          }
        }}
      >
        <ContextMenuTrigger
          render={(props) => <button type="button" {...props} />}
          aria-pressed={isSelected}
          title={topic.question}
          className={cn(
            "nopan size-full cursor-pointer overflow-hidden rounded-lg border px-2.5 py-1 text-left font-semibold text-sm leading-tight outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring",
            look,
            topic.goal &&
              "border-2 border-highlight-foreground border-solid bg-highlight text-highlight-foreground hover:bg-highlight/80",
            isSelected && "outline-2 outline-foreground",
          )}
          onClick={() => {
            onSelect(topic.id);
          }}
        >
          {topic.title} <span className="block font-medium text-xs opacity-80">{label}</span>
        </ContextMenuTrigger>
        <HotkeyContextMenuPopup aria-label={topic.title} className="w-56">
          {actions.map(({ id, hotkey, label: actionLabel }, index) => (
            <Fragment key={id}>
              {id === "delete" && index > 0 ? <ContextMenuSeparator /> : undefined}
              <HotkeyContextMenuItem
                hotkey={hotkey}
                variant={id === "delete" ? "destructive" : "default"}
                onClick={() => {
                  onAction(id, topic);
                }}
              >
                {actionLabel}
              </HotkeyContextMenuItem>
            </Fragment>
          ))}
        </HotkeyContextMenuPopup>
      </ContextMenu>
      <FoldButton {...data} />
    </>
  );
}

function FoldButton({ topic, foldedCount, isOpened, isSelected, onToggle }: TopicNode["data"]) {
  if (foldedCount === 0 && !isOpened) {
    return;
  }
  const props = {
    variant: "outline",
    size: "xs",
    className: cn("nopan absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-full", MAP_CONTROL),
    "aria-label": isOpened
      ? `Fold what follows ${topic.title}`
      : `Show ${foldedCount} more after ${topic.title}`,
    children: isOpened ? "−" : `+${foldedCount}`,
    onClick: () => {
      onToggle(topic.id);
    },
  } as const;
  return isSelected ? <HotkeyButton {...props} hotkey="E" /> : <Button {...props} />;
}

function Paths({ data: { layout, onPath } }: NodeProps<PathsNode>) {
  const settled = new Set(
    layout.nodes
      .filter(({ topic }) => topic.completed || topic.lesson === "written")
      .map(({ topic }) => topic.id),
  );
  return (
    <svg aria-hidden="true" className="pointer-events-none size-full overflow-visible">
      {layout.edges.map((edge) => {
        const isOnPath = onPath.has(edge.to);
        const isSettled = settled.has(edge.to);
        return (
          <path
            key={`${edge.from}>${edge.to}`}
            d={edgePath(edge)}
            fill="none"
            strokeWidth={isOnPath ? 3 : 1.5}
            strokeDasharray={isSettled ? undefined : "5 5"}
            className={cn(
              isOnPath ? "stroke-primary" : "stroke-muted-foreground",
              !isOnPath && !isSettled && "opacity-50",
            )}
          />
        );
      })}
    </svg>
  );
}

type TopicMapProps = {
  topics: readonly Topic[];
  visible: readonly Topic[];
  opened: ReadonlySet<TopicId>;
  selectedId: TopicId | undefined;
  onSelect: (topicId: TopicId) => void;
  onToggle: (topicId: TopicId) => void;
  onAction: (action: TopicAction["id"], topic: Topic) => void;
};

export function TopicMap(props: TopicMapProps) {
  return (
    <ReactFlowProvider>
      <MapCanvas {...props} />
    </ReactFlowProvider>
  );
}

function MapCanvas({
  topics,
  visible,
  opened,
  selectedId,
  onSelect,
  onToggle,
  onAction,
}: TopicMapProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const container = useRef<HTMLElement>(null);
  const layout = layoutMap(visible);
  const selected = layout.nodes.find(({ topic }) => topic.id === selectedId);
  const visibleIds = new Set(visible.map(({ id }) => id));
  const foldedAfter = (topicId: TopicId) =>
    topics.filter(({ id, requires }) => requires.includes(topicId) && !visibleIds.has(id)).length;
  const nodes: (TopicNode | PathsNode)[] = [
    {
      id: PATHS_ID,
      type: "paths",
      position: { x: 0, y: 0 },
      width: layout.columnCount * COLUMN_WIDTH,
      height: layout.rowCount * ROW_HEIGHT,
      zIndex: -1,
      data: {
        layout,
        onPath: new Set(topics.filter(({ goal }) => goal).flatMap(({ id }) => pathTo(id, topics))),
      },
    },
    ...layout.nodes.map(({ topic, x, row }): TopicNode => ({
      id: topic.id,
      type: "topic",
      position: { x: x * COLUMN_WIDTH - NODE_WIDTH / 2, y: row * ROW_HEIGHT },
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      style: { pointerEvents: "all" },
      data: {
        topic,
        label: nodeLabel(topic, topics),
        look: LOOKS[standing(topic, topics)].className,
        isSelected: topic.id === selectedId,
        foldedCount: foldedAfter(topic.id),
        isOpened: opened.has(topic.id),
        actions: topicActions(topic, topics),
        onSelect,
        onToggle,
        onAction,
        onMenuOpenChange: setIsMenuOpen,
      },
    })),
  ];

  const move = (direction: Direction) => {
    const target = selectedId === undefined ? null : neighbour(layout, selectedId, direction);
    if (target !== null) {
      onSelect(target);
    }
  };
  useHotkey("ArrowUp", () => {
    move("up");
  });
  useHotkey("ArrowDown", () => {
    move("down");
  });
  useHotkey("ArrowLeft", () => {
    move("left");
  });
  useHotkey("ArrowRight", () => {
    move("right");
  });

  return (
    <section
      ref={container}
      aria-label="Topic map"
      className="relative h-[calc(100svh-19rem)] min-h-80 w-full border-y bg-muted/50 sm:h-[calc(100svh-14rem)]"
    >
      <ReactFlow
        className="[--xy-attribution-background-color:transparent] [--xy-background-color:transparent]"
        nodes={nodes}
        nodeTypes={NODE_TYPES}
        defaultViewport={START}
        attributionPosition="bottom-left"
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        elementsSelectable={false}
        disableKeyboardA11y
        zoomOnScroll={false}
        zoomOnDoubleClick={false}
        preventScrolling={false}
      />
      <MapControls
        centre={
          selected === undefined
            ? undefined
            : { x: selected.x * COLUMN_WIDTH, y: selected.row * ROW_HEIGHT + NODE_HEIGHT / 2 }
        }
        container={container}
        isHeld={isMenuOpen}
      />
    </section>
  );
}

function MapControls({
  centre,
  container,
  isHeld,
}: {
  centre: { x: number; y: number } | undefined;
  container: RefObject<HTMLElement | null>;
  isHeld: boolean;
}) {
  const { fitView, zoomIn, zoomOut, getViewport, setViewport, viewportInitialized } =
    useReactFlow();

  const centreX = centre?.x;
  const centreY = centre?.y;
  useEffect(() => {
    const map = container.current;
    if (
      isHeld ||
      !viewportInitialized ||
      centreX === undefined ||
      centreY === undefined ||
      map === null
    ) {
      return;
    }
    const { zoom } = getViewport();
    void setViewport(
      {
        x: map.clientWidth / 2 - centreX * zoom,
        y: map.clientHeight * SELECTION_HEIGHT - centreY * zoom,
        zoom,
      },
      { duration: MOVE_MS },
    );
  }, [isHeld, centreX, centreY, viewportInitialized, getViewport, setViewport, container]);

  return (
    <div className="absolute right-3 bottom-3 flex gap-2">
      <HotkeyButton
        variant="outline"
        size="sm"
        className={MAP_CONTROL}
        hotkey="-"
        aria-label="Zoom out"
        onClick={() => {
          void zoomOut({ duration: MOVE_MS });
        }}
      >
        −
      </HotkeyButton>
      <HotkeyButton
        variant="outline"
        size="sm"
        className={MAP_CONTROL}
        hotkey="="
        aria-label="Zoom in"
        onClick={() => {
          void zoomIn({ duration: MOVE_MS });
        }}
      >
        +
      </HotkeyButton>
      <HotkeyButton
        variant="outline"
        size="sm"
        className={MAP_CONTROL}
        hotkey="0"
        onClick={() => {
          void fitView({ duration: MOVE_MS, padding: WHOLE_MAP_PADDING });
        }}
      >
        Whole map
      </HotkeyButton>
    </div>
  );
}
