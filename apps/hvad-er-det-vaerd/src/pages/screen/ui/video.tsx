import { useEffect, useRef, useState } from "react";
import { z } from "zod";

import type { VideoId } from "../../../shared/api/index.ts";

const PLAYER_ORIGIN = "https://www.youtube-nocookie.com";
const EndedMessageSchema = z.string().regex(/"playerState":0\b/u);
const BlockedMessageSchema = z.string().regex(/"playerState":-1\b/u);

function tellPlayer(frame: HTMLIFrameElement | null, message: Record<string, unknown>) {
  frame?.contentWindow?.postMessage(JSON.stringify(message), PLAYER_ORIGIN);
}

function command(frame: HTMLIFrameElement | null, func: string, args: readonly unknown[] = []) {
  tellPlayer(frame, { event: "command", func, args });
}

function useFirstPress(onPress: () => void) {
  useEffect(() => {
    window.addEventListener("click", onPress);
    window.addEventListener("keydown", onPress);
    return () => {
      window.removeEventListener("click", onPress);
      window.removeEventListener("keydown", onPress);
    };
  }, [onPress]);
}

function playerUrl(video: VideoId) {
  const url = new URL(`/embed/${video}`, PLAYER_ORIGIN);
  url.search = new URLSearchParams({
    autoplay: "1",
    controls: "0",
    rel: "0",
    playsinline: "1",
    enablejsapi: "1",
    origin: window.location.origin,
  }).toString();
  return url.href;
}

function Player({ video }: { video: VideoId }) {
  const [hasEnded, setHasEnded] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const onMessage = ({ data, origin, source }: MessageEvent) => {
      if (origin !== PLAYER_ORIGIN || source !== frame.current?.contentWindow) {
        return;
      }
      if (EndedMessageSchema.safeParse(data).success) {
        setHasEnded(true);
      }
      if (BlockedMessageSchema.safeParse(data).success && !navigator.userActivation.hasBeenActive) {
        setIsMuted(true);
        command(frame.current, "mute");
        command(frame.current, "playVideo");
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, []);
  useFirstPress(() => {
    if (isMuted) {
      setIsMuted(false);
      command(frame.current, "unMute");
      command(frame.current, "seekTo", [0, true]);
      command(frame.current, "playVideo");
    }
  });
  return hasEnded ? null : (
    <div className="absolute inset-0 bg-black">
      <iframe
        ref={frame}
        title="Video"
        src={playerUrl(video)}
        allow="autoplay; encrypted-media"
        // oxlint-disable-next-line react/iframe-missing-sandbox
        sandbox="allow-scripts allow-same-origin allow-presentation"
        referrerPolicy="strict-origin-when-cross-origin"
        className="size-full"
        onLoad={() => {
          tellPlayer(frame.current, { event: "listening" });
        }}
      />
      {isMuted ? (
        <button
          type="button"
          className="absolute inset-0 grid size-full place-items-end justify-center pb-[4cqw]"
        >
          <span className="rounded-full bg-black/80 px-[3cqw] py-[1.2cqw] font-bold text-[3cqw] text-white leading-none">
            🔇 Klik på skærmen for lyd
          </span>
        </button>
      ) : null}
    </div>
  );
}

function SoundHint() {
  const [canPlaySound, setCanPlaySound] = useState(() => navigator.userActivation.hasBeenActive);
  useFirstPress(() => {
    setCanPlaySound(true);
  });
  return canPlaySound ? null : (
    <p className="absolute top-[1cqw] left-1/2 -translate-x-1/2 rounded-full bg-black/80 px-[2cqw] py-[0.6cqw] font-bold text-[1.6cqw] text-white">
      🔊 Klik på skærmen, så videoen kan afspilles med lyd
    </p>
  );
}

export function Video({ video, isPlaying }: { video: VideoId; isPlaying: boolean }) {
  return isPlaying ? <Player video={video} /> : <SoundHint />;
}
