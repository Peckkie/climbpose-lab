// MediaPipe's wasm loader calls importScripts(), which module workers don't allow: load it with a
// synchronous request instead and run it in the global scope. Imported first by every worker.
/// <reference lib="webworker" />
(self as unknown as { importScripts: (...u: string[]) => void }).importScripts = (...urls: string[]) => {
  for (const u of urls) {
    const x = new XMLHttpRequest(); x.open('GET', u, false); x.send();
    if (x.status !== 200) throw new Error(`could not load ${u} (${x.status})`);
    (0, eval)(x.responseText);
  }
};
export {};
