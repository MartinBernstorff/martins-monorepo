import type { Mechanic, Wheel } from "../api/contract.ts";

type Explanation = { icon: string; name: string; description: string };

export const MECHANICS: Record<Mechanic, Explanation> = {
  hourglass: {
    icon: "⏳",
    name: "Timeglasset",
    description: "Når værten vender timeglasset, mister sløve hold 5 % af pointene i sekundet.",
  },
  "high-roller": {
    icon: "🎰",
    name: "High-roller",
    description: "Tredobler jeres point for tingen. Kan bruges én gang.",
  },
  backstabber: {
    icon: "🔪",
    name: "Backstabber",
    description: "Stjæl halvdelen af et andet holds point for tingen. Kan bruges én gang.",
  },
  castration: {
    icon: "✂️",
    name: "Kastrering",
    description: "Klip det sidste ciffer af et andet holds bud. Kan bruges én gang.",
  },
  peeper: {
    icon: "👀",
    name: "Lureren",
    description: "Kig med, når et andet hold byder. Kan bruges én gang.",
  },
  blind: {
    icon: "🙈",
    name: "Blændet",
    description: "Ingen billeder. Lyt godt efter, når værten læser op.",
  },
  untitled: {
    icon: "❓",
    name: "Navnløs",
    description: "I får kun billedet. Hvad er det overhovedet?",
  },
  striptease: {
    icon: "💃",
    name: "Striptease",
    description: "Tingen smider tøjet lidt efter lidt. Byd tidligt, og få op til dobbelt point.",
  },
  baller: {
    icon: "💰",
    name: "Baller",
    description: "Er I nærige? Et bud under prisen giver 0 point.",
  },
  wheel: {
    icon: "🎡",
    name: "Lykkehjulet",
    description: "Buddene er låst. Nu bestemmer hjulet, hvad de er værd.",
  },
};

export const WHEEL_OUTCOMES: Record<Wheel, { short: string; name: string }> = {
  double: { short: "×2", name: "Dobbelt point" },
  triple: { short: "×3", name: "Tredobbelt point" },
  half: { short: "×½", name: "Halve point" },
  reversed: { short: "🙃", name: "Det værste bud vinder" },
};
