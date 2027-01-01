export function niceStep(raw: number) {
  const power = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((multiple) => multiple * power).find((step) => step >= raw) ?? raw;
}

export function formatShort(value: number) {
  const magnitude = Math.abs(value);
  const text =
    magnitude >= 1e6
      ? `${(magnitude / 1e6).toLocaleString("da-DK", { maximumFractionDigits: 2 })} mio.`
      : magnitude >= 1e3
        ? `${Math.round(magnitude / 1e3)}k`
        : `${Math.round(magnitude)}`;
  return `${value < 0 ? "−" : ""}${text}`;
}
