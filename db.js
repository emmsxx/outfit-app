// Stores closet items and saved looks in IndexedDB, on this device.
const db = (() => {
  let opening;

  function open() {
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("outfit-app", 2);
      request.onupgradeneeded = (event) => {
        if (event.oldVersion < 1) request.result.createObjectStore("items", { keyPath: "id" });
        if (event.oldVersion < 2) request.result.createObjectStore("looks", { keyPath: "id" });
      };
      request.onsuccess = () => {
        // Lets a newer version of the app, open in another tab, update the storage.
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Open in another tab"));
    });
    return opening;
  }

  // Resolves only once the data is safely written, not just requested.
  // Everything in one call succeeds together or not at all.
  async function run(mode, work) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(["items", "looks"], mode);
      const result = work(transaction.objectStore("items"), transaction.objectStore("looks"));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }

  return {
    async load() {
      const requests = await run("readonly", (items, looks) => [items.getAll(), looks.getAll()]);
      return { items: requests[0].result, looks: requests[1].result };
    },
    save: ({ items = [], looks = [] }) => run("readwrite", (itemStore, lookStore) => {
      items.forEach((item) => itemStore.put(item));
      looks.forEach((look) => lookStore.put(look));
    }),
    // Takes ids.
    remove: ({ items = [], looks = [] }) => run("readwrite", (itemStore, lookStore) => {
      items.forEach((id) => itemStore.delete(id));
      looks.forEach((id) => lookStore.delete(id));
    }),
  };
})();
