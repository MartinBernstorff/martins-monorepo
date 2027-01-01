const LONGEST_HOLD_MS = 2000;

export function holdKeyboard() {
  const holder = document.createElement("input");
  holder.ariaHidden = "true";
  holder.style.cssText = "position:fixed;top:0;opacity:0;pointer-events:none;font-size:16px";
  document.body.append(holder);
  holder.focus({ preventScroll: true });
  const release = () => {
    holder.remove();
  };
  holder.addEventListener("blur", release, { once: true });
  setTimeout(release, LONGEST_HOLD_MS);
}
