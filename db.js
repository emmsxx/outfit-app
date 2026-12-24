// Stores closet items in IndexedDB, on this device.
const db = (() => {
  let opening;

  function open() {
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("outfit-app", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("items", { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return opening;
  }

  // Resolves only once the data is safely written, not just requested.
  async function run(mode, work) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction("items", mode);
      const request = work(transaction.objectStore("items"));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }

  return {
    all: () => run("readonly", (store) => store.getAll()),
    // Saves every item or, if anything fails, none of them.
    save: (items) => run("readwrite", (store) => { items.forEach((item) => store.put(item)); }),
    remove: (id) => run("readwrite", (store) => store.delete(id)),
  };
})();
