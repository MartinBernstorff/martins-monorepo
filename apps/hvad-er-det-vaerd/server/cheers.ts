const MOST_PER_TAP = 21;
const EMOJIS_PER_TAP = [1, 1, 2, 3, 5, 8, 13, MOST_PER_TAP];

export function emojisForTap(chain: number) {
  return EMOJIS_PER_TAP[chain - 1] ?? MOST_PER_TAP;
}
