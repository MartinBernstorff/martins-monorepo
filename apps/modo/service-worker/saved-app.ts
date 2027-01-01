const PAGE = "/";
const ASSET = /\/assets\/[\w.-]+/gu;

type Store = Pick<Cache, "match" | "put" | "delete"> & {
  keys: () => Promise<readonly Pick<Request, "url">[]>;
};
type Download = (path: string, init?: { cache: "no-cache" }) => Promise<Response>;

const assetsIn = (text: string) => new Set(text.match(ASSET));

export function createSavedApp(store: Store, download: Download) {
  const open = async (path: string) => {
    const saved = await store.match(path);
    if (saved !== undefined) {
      return saved;
    }
    const response = await download(path);
    if (response.ok) {
      await store.put(path, response.clone());
    }
    return response;
  };

  const openAll = async (paths: ReadonlySet<string>) =>
    await Promise.all(
      [...paths].map(async (path) => {
        const response = await open(path);
        if (!response.ok) {
          throw new Error(`The server answered ${response.status} for ${path}`);
        }
        return path.endsWith(".css") ? await response.text() : "";
      }),
    );

  return {
    asset: open,
    page: async () => (await store.match(PAGE)) ?? (await download(PAGE)),
    async update() {
      const response = await download(PAGE, { cache: "no-cache" });
      if (!response.ok) {
        throw new Error(`The server answered ${response.status}`);
      }
      const page = await response.clone().text();
      const saved = await store.match(PAGE);
      if ((await saved?.text()) === page) {
        return;
      }
      const styles = await openAll(assetsIn(page));
      await store.put(PAGE, response);

      const used = assetsIn([page, ...styles].join("\n"));
      const savedPaths = (await store.keys()).map(({ url }) => new URL(url).pathname);
      await Promise.all(
        savedPaths
          .filter((path) => path !== PAGE && !used.has(path))
          .map(async (path) => await store.delete(path)),
      );
    },
  };
}
