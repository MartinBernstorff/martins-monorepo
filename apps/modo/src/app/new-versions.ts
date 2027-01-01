const IDLE_AFTER_MS = 60_000;
const UNFINISHED = 'dialog[open], [role="dialog"], [role="alertdialog"], [data-unsaved]';
const INPUTS = ["keydown", "pointerdown", "wheel"] as const;

export function followNewVersions({
  isOutdated,
  reload,
  offer,
}: {
  isOutdated: () => Promise<boolean>;
  reload: () => void;
  offer: () => void;
}) {
  let lastInputAt: number | null = null;
  let isOffered = false;
  let isStopped = false;

  const noteInput = () => {
    lastInputAt = Date.now();
  };
  const isIdle = () =>
    document.querySelector(UNFINISHED) === null &&
    (lastInputAt === null || Date.now() - lastInputAt >= IDLE_AFTER_MS);
  const check = async () => {
    if (!(await isOutdated()) || isStopped) {
      return;
    }
    if (isIdle()) {
      reload();
    } else if (!isOffered && document.visibilityState === "visible") {
      isOffered = true;
      offer();
    }
  };
  const checkOnReturn = () => {
    if (document.visibilityState === "visible") {
      void check();
    }
  };

  void check();
  const timer = setInterval(() => void check(), IDLE_AFTER_MS);
  document.addEventListener("visibilitychange", checkOnReturn);
  for (const input of INPUTS) {
    document.addEventListener(input, noteInput, { capture: true, passive: true });
  }
  return () => {
    isStopped = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", checkOnReturn);
    for (const input of INPUTS) {
      document.removeEventListener(input, noteInput, { capture: true });
    }
  };
}
