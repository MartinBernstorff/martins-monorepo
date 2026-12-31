import { z } from "zod";

import { EmojiSchema } from "../../../shared/api/index.ts";

export const TEAM_EMOJIS = z
  .array(EmojiSchema)
  .parse([
    "🦆",
    "🐙",
    "🦄",
    "🦖",
    "🐸",
    "🦊",
    "🐷",
    "🦥",
    "🐝",
    "🦩",
    "🐌",
    "🦀",
    "👻",
    "🤖",
    "👽",
    "🤡",
    "👑",
    "🧦",
    "🎩",
    "💃",
    "🪩",
    "🎸",
    "🚀",
    "🛸",
    "🌵",
    "🍄",
    "🌈",
    "🔥",
    "🍕",
    "🌭",
    "🥨",
    "🧀",
    "🍌",
    "🍍",
    "🍾",
    "🍺",
  ]);
