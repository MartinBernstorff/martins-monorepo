const SILENT_FOR_MS = 50_000;
const RECONNECT_AFTER_MS = 3000;

export function followChanges(onChange: () => void) {
  let source: EventSource | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const reconnectIn = (delay: number) => {
    clearTimeout(timer);
    timer = setTimeout(connect, delay);
  };
  const stayConnected = () => {
    reconnectIn(SILENT_FOR_MS);
  };
  function connect() {
    source?.close();
    source = new EventSource("/api/events");
    source.addEventListener("message", () => {
      stayConnected();
      onChange();
    });
    source.addEventListener("heartbeat", stayConnected);
    source.addEventListener("error", () => {
      reconnectIn(RECONNECT_AFTER_MS);
    });
    stayConnected();
  }
  const catchUp = () => {
    if (document.visibilityState === "visible") {
      onChange();
    }
  };

  connect();
  document.addEventListener("visibilitychange", catchUp);
  return () => {
    document.removeEventListener("visibilitychange", catchUp);
    clearTimeout(timer);
    source?.close();
  };
}
