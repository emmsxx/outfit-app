// Stores closet items, saved looks and look categories in IndexedDB, on this device.
const db = (() => {
  const STORES = ["items", "looks", "categories"];
  let opening;

  function open() {
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("outfit-app", 3);
      request.onupgradeneeded = (event) => {
        if (event.oldVersion < 1) request.result.createObjectStore("items", { keyPath: "id" });
        if (event.oldVersion < 2) request.result.createObjectStore("looks", { keyPath: "id" });
        if (event.oldVersion < 3) {
          // Made only once, so a category someone deletes doesn't come back.
          const store = request.result.createObjectStore("categories", { keyPath: "id" });
          [["office", "Office"], ["casual", "Casual"], ["going-out", "Going out"]]
            .forEach(([id, name], order) => store.put({ id, name, order, keys: [] }));
        }
      };
      request.onsuccess = () => {
        // Phones sometimes close the storage of an app in the background. The next save then opens it again.
        request.result.onclose = () => { opening = undefined; };
        // Lets a newer version of the app, open in another tab, update the storage.
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Open in another tab"));
    });
    opening.catch(() => { opening = undefined; }); // so the next try starts afresh
    return opening;
  }

  // Resolves only once the data is safely written, not just requested.
  // Everything in one call succeeds together or not at all.
  async function run(mode, work) {
    try {
      return await transact(mode, work);
    } catch (error) {
      if (mode === "readwrite") {
        saveFailed(error); // safety.js: always tell them
        error.unsaved = true;
      }
      throw error;
    }
  }

  async function transact(mode, work) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORES, mode, { durability: "strict" }); // really on the disk
      const result = work((name) => transaction.objectStore(name));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error("Storage stopped"));
    });
  }

  // Both take { items, looks, categories }: records to save, and ids to remove.
  const change = (saved, removed = {}) => run("readwrite", (store) => {
    for (const name of STORES) {
      removed[name]?.forEach((id) => store(name).delete(id));
      saved[name]?.forEach((record) => store(name).put(record));
    }
  });

  return {
    async load() {
      const requests = await run("readonly", (store) => STORES.map((name) => store(name).getAll()));
      return Object.fromEntries(STORES.map((name, i) => [name, requests[i].result]));
    },
    change,
    save: (saved) => change(saved),
    remove: (removed) => change({}, removed),
  };
})();
