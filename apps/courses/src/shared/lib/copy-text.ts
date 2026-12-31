function copyWithoutClipboardApi(text: string) {
  const focused = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.className = "fixed top-0 left-0 opacity-0";
  document.body.append(field);
  field.focus({ preventScroll: true });
  field.select();
  try {
    if (!document.execCommand("copy")) {
      throw new Error("The browser refused to copy");
    }
  } finally {
    field.remove();
    if (focused instanceof HTMLElement) {
      focused.focus({ preventScroll: true });
    }
  }
}

export async function copyText(text: string) {
  if ("clipboard" in navigator) {
    await navigator.clipboard.writeText(text);
  } else {
    copyWithoutClipboardApi(text);
  }
}
