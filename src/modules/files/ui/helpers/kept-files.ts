// Files kept on this device until the server has them, in IndexedDB: localStorage, where the
// outbox is, holds only text, and too little of it.

export type KeptFile = {
  id: string;
  name: string;
  type: string;
  data: Blob;
  /** Whose it is, so the next account to sign in here neither sees nor sends it. */
  account: string;
  /** When it was added: the order they are sent in. */
  at: number;
};

export type Kept = {
  all: () => Promise<KeptFile[]>;
  has: (id: string) => Promise<boolean>;
  put: (file: KeptFile) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

const STORE = "unsent";

const answered = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error ?? new Error("IndexedDB failed")));
  });

const open = () => {
  const request = indexedDB.open("pad-files", 1);
  request.addEventListener("upgradeneeded", () =>
    request.result.createObjectStore(STORE, { keyPath: "id" }),
  );
  return answered(request);
};

/**
 * The files `account` keeps here. Where the browser refuses (a private window, a full disk), a
 * file is only in this tab's memory, and lasts as long as it.
 */
export function keptFiles(account: () => string): Kept {
  const inMemory = new Set<string>();
  let database: Promise<IDBDatabase> | undefined;
  const within = async <T>(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => IDBRequest<T>,
  ) => {
    const db = await (database ??= open());
    return answered(work(db.transaction(STORE, mode).objectStore(STORE)));
  };
  return {
    all: async () => {
      const files = await within<KeptFile[]>("readonly", (s) => s.getAll()).catch(() => []);
      return files.filter((f) => f.account === account()).toSorted((a, b) => a.at - b.at);
    },
    has: async (id) =>
      inMemory.has(id) || (await within("readonly", (s) => s.count(id)).catch(() => 1)) > 0,
    put: async (file) => {
      await within("readwrite", (s) => s.put(file)).catch(() => inMemory.add(file.id));
    },
    remove: async (id) => {
      inMemory.delete(id);
      await within("readwrite", (s) => s.delete(id)).catch(() => {});
    },
  };
}
