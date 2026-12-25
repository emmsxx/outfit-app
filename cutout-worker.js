// Runs the background removal model away from the page, so the page stays responsive and a
// failure here can't take it down. cutout.js stops this worker to free its memory.
// It only reads files that cutout.js has already downloaded.
let ort;
let session;
let loadedModel;

async function downloaded(cacheName, url) {
  const response = await (await caches.open(cacheName)).match(url);
  if (!response) throw new Error(`Not downloaded: ${url}`);
  return response;
}

async function load({ cacheName, engineUrl, wasmUrl, modelUrl }) {
  if (loadedModel === modelUrl) return;
  if (!ort) {
    const code = await (await downloaded(cacheName, engineUrl)).text();
    const codeUrl = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    ort = await import(codeUrl);
    ort.env.logLevel = "error";
    ort.env.wasm.numThreads = 1; // more threads need special server settings that GitHub Pages lacks
    ort.env.wasm.wasmBinary = await (await downloaded(cacheName, wasmUrl)).arrayBuffer();
  }
  await session?.release();
  loadedModel = null;
  const model = new Uint8Array(await (await downloaded(cacheName, modelUrl)).arrayBuffer());
  session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  loadedModel = modelUrl;
}

self.onmessage = async ({ data }) => {
  try {
    await load(data);
    const { input, size } = data;
    const tensor = new ort.Tensor("float32", input, [1, 3, size, size]);
    const output = await session.run({ [session.inputNames[0]]: tensor });
    // The first output is the finished mask: one number per pixel, higher for clothes.
    const mask = Float32Array.from(output[session.outputNames[0]].data.subarray(0, size * size));
    self.postMessage({ mask }, [mask.buffer]);
  } catch (error) {
    self.postMessage({ error: String(error?.message ?? error) });
  }
};
