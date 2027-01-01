const ANSWER_WITHIN_MS = 60_000;

async function askForUpdate() {
  const { active } = await navigator.serviceWorker.ready;
  return await new Promise<boolean>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const answer = (isUpdated: boolean) => {
      clearTimeout(timer);
      port1.close();
      resolve(isUpdated);
    };
    const timer = setTimeout(answer, ANSWER_WITHIN_MS, false);
    port1.addEventListener("message", ({ data }) => {
      answer(data === true);
    });
    port1.start();
    active?.postMessage("update", [port2]);
  });
}

function ownAssets() {
  return [...document.head.querySelectorAll("script[src], link[href]")]
    .map((element) => element.getAttribute("src") ?? element.getAttribute("href") ?? "")
    .filter((path) => path.startsWith("/assets/"));
}

export async function isOutdated() {
  if (!(await askForUpdate())) {
    return false;
  }
  const saved = await caches.match("/");
  const page = await saved?.text();
  return page !== undefined && ownAssets().some((path) => !page.includes(path));
}

export function installApp() {
  void navigator.serviceWorker.register("/service-worker.js", { type: "module" });
}
