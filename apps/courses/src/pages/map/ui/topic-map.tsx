import { useHotkey } from "@tanstack/react-hotkeys";
import { pathTo, standing } from "@martins-monorepo/course-format";
import type { Topic, TopicId, TopicStanding } from "@martins-monorepo/course-format";
import { HotkeyButton, cn } from "@martins-monorepo/ui-lib";
import { ReactFlow, ReactFlowProvider, useReactFlow } from "@xyflow/react";
import type { Node, NodeProps } from "@xyflow/react";
import { useEffect, useRef } from "react";
import type { RefObject } from "react";

import { layoutMap, neighbour } from "../model/layout.ts";
import type { Direction, Edge, MapLayout } from "../model/layout.ts";

const COLUMN_WIDTH = 188;
const ROW_HEIGHT = 112;
const NODE_WIDTH = 172;
const NODE_HEIGHT = 64;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 2;
const MOVE_MS = 200;
const START = { x: 0, y: 0, zoom: 0.9 };
const SELECTION_HEIGHT = 0.3;
const CONTROL = "dark:bg-popover dark:data-pressed:bg-accent dark:hover:bg-accent";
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
    onSelect: (topicId: TopicId) => void;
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
  return topic.destination ? "Destination" : LOOKS[standing(topic, topics)].label;
}

function TopicBox({ data: { topic, label, look, isSelected, onSelect } }: NodeProps<TopicNode>) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      title={topic.question}
      className={cn(
        "nopan size-full cursor-pointer overflow-hidden rounded-lg border px-2.5 py-1 text-left font-semibold text-sm leading-tight outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring",
        look,
        topic.destination &&
          "border-2 border-highlight-foreground border-solid bg-highlight text-highlight-foreground hover:bg-highlight/80",
        isSelected && "outline-2 outline-foreground",
      )}
      onClick={() => {
        onSelect(topic.id);
      }}
    >
      {topic.title} <span className="block font-medium text-xs opacity-80">{label}</span>
    </button>
  );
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
  selectedId: TopicId | undefined;
  onSelect: (topicId: TopicId) => void;
};

export function TopicMap(props: TopicMapProps) {
  return (
    <ReactFlowProvider>
      <MapCanvas {...props} />
    </ReactFlowProvider>
  );
}

function MapCanvas({ topics, selectedId, onSelect }: TopicMapProps) {
  const container = useRef<HTMLElement>(null);
  const layout = layoutMap(topics);
  const destination = topics.find((topic) => topic.destination);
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
        onPath: new Set(destination === undefined ? [] : pathTo(destination.id, topics)),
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
        onSelect,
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
      className="relative h-[62svh] min-h-96 w-full border-y bg-muted/50"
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
      <MapControls selectedId={selectedId} container={container} />
    </section>
  );
}

function MapControls({
  selectedId,
  container,
}: {
  selectedId: TopicId | undefined;
  container: RefObject<HTMLElement | null>;
}) {
  const { fitView, zoomIn, zoomOut, getNode, getViewport, setViewport, viewportInitialized } =
    useReactFlow();

  useEffect(() => {
    const node = selectedId === undefined ? undefined : getNode(selectedId);
    const map = container.current;
    if (!viewportInitialized || node === undefined || map === null) {
      return;
    }
    const { zoom } = getViewport();
    void setViewport(
      {
        x: map.clientWidth / 2 - (node.position.x + NODE_WIDTH / 2) * zoom,
        y: map.clientHeight * SELECTION_HEIGHT - (node.position.y + NODE_HEIGHT / 2) * zoom,
        zoom,
      },
      { duration: MOVE_MS },
    );
  }, [selectedId, viewportInitialized, getNode, getViewport, setViewport, container]);

  return (
    <div className="absolute right-3 bottom-3 flex gap-2">
      <HotkeyButton
        variant="outline"
        size="sm"
        className={CONTROL}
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
        className={CONTROL}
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
        className={CONTROL}
        hotkey="0"
        onClick={() => {
          void fitView({ duration: MOVE_MS, padding: 0.05 });
        }}
      >
        Whole map
      </HotkeyButton>
    </div>
  );
}
