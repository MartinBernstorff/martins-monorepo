import { useEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import type { CardId } from "@/shared/api";
import { debugLog, DebugMessageSchema } from "@/shared/lib/debug-log";
import { cn } from "@/shared/lib/utils";
import type { CardDocument } from "../lib/card-document";
import type { ReviewCard } from "../model/review-session";

export function CardView({
  card,
  revealed,
  onReveal,
}: {
  card: ReviewCard;
  revealed: boolean;
  onReveal: () => void;
}) {
  const [questionLoaded, setQuestionLoaded] = useState(false);
  return (
    <article
      className={cn(
        "relative size-full overflow-hidden rounded-3xl bg-zinc-100 text-black shadow-xl ring-1 ring-black/5",
        !questionLoaded && "invisible",
      )}
    >
      <CardFace
        cardId={card.cardId}
        title="Question"
        document={card.documents.question}
        hidden={revealed}
        onLoaded={() => {
          setQuestionLoaded(true);
        }}
      >
        {(className) => (
          <button
            type="button"
            aria-label="Show answer"
            tabIndex={-1}
            className={cn(className, "cursor-pointer")}
            onClick={onReveal}
          />
        )}
      </CardFace>
      <CardFace
        cardId={card.cardId}
        title="Answer"
        document={card.documents.answer}
        hidden={!revealed}
      >
        {(className) => <div className={className} />}
      </CardFace>
    </article>
  );
}

const PixelsSchema = z.number().nonnegative().brand<"Pixels">();
type Pixels = z.infer<typeof PixelsSchema>;

type FaceSize = { height: Pixels; overflows: boolean };

const ZoomSchema = z.number().positive().max(1).brand<"Zoom">();
type Zoom = z.infer<typeof ZoomSchema>;

const ZOOMS: readonly Zoom[] = [1, 0.9, 0.8, 0.7, 0.6].map((zoom) => ZoomSchema.parse(zoom));

function fitFace(face: HTMLElement | null, frame: HTMLIFrameElement | null): FaceSize | null {
  const content = frame?.contentDocument;
  if (face === null || !content?.body) return null;
  const root = content.documentElement;
  let height = PixelsSchema.parse(0);
  for (const zoom of ZOOMS) {
    content.body.style.zoom = String(zoom);
    height = PixelsSchema.parse(Math.ceil(root.getBoundingClientRect().height));
    if (height <= face.clientHeight && root.scrollWidth <= root.clientWidth) {
      return { height, overflows: false };
    }
  }
  return { height, overflows: true };
}

function traceFace(cardId: CardId, title: string, event: string, size: FaceSize | null): void {
  const result =
    size === null
      ? "not fitted (hidden)"
      : `${size.height}px${size.overflows ? ", overflows" : ""}`;
  debugLog("card", DebugMessageSchema.parse(`${title} ${cardId} ${event}: ${result}`));
}

function CardFace({
  cardId,
  title,
  document,
  hidden,
  onLoaded,
  children,
}: {
  cardId: CardId;
  title: string;
  document: CardDocument;
  hidden: boolean;
  onLoaded?: () => void;
  children: (className: string) => ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState<FaceSize | null>(null);
  const [loaded, setLoaded] = useState(false);
  const measure = (): void => {
    const fitted = fitFace(scroller.current, frame.current);
    const text = frame.current?.contentDocument?.body?.textContent?.trim().length ?? 0;
    traceFace(cardId, title, `loaded, ${text} characters of text`, fitted);
    setSize(fitted);
    setLoaded(true);
    onLoaded?.();
  };

  useEffect(() => {
    const face = scroller.current;
    if (face === null) return;
    const observer = new ResizeObserver(() => {
      const fitted = fitFace(face, frame.current);
      if (fitted === null) traceFace(cardId, title, "resized", fitted);
      setSize(fitted);
    });
    observer.observe(face);
    debugLog("card", DebugMessageSchema.parse(`${title} ${cardId} mounted`));
    return () => {
      observer.disconnect();
    };
  }, [cardId, title]);

  return (
    <div
      ref={scroller}
      className={cn("absolute inset-0 overflow-y-auto overscroll-contain", hidden && "invisible")}
    >
      <div className="relative flex min-h-full flex-col">
        <iframe
          ref={frame}
          title={title}
          sandbox="allow-same-origin"
          srcDoc={document}
          onLoad={measure}
          className={cn(
            "w-px min-w-full shrink-0 grow scheme-light",
            (!loaded || size === null) && "invisible",
          )}
          style={size === null ? undefined : { height: size.height }}
        />
        {children(cn("absolute inset-0", size?.overflows === true ? "touch-pan-y" : "touch-none"))}
      </div>
    </div>
  );
}
