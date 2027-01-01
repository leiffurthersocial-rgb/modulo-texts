const CACHE = 'pdf-engine';

async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open(CACHE);
  } catch {
    return null; // Not available in private windows and on addresses without https.
  }
}

async function load(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const get = () => fetch(url);
  const response = await get()
    .catch(() => new Promise((done) => setTimeout(done, 800)).then(get))
    .catch(() => {
      throw new Error('The PDF engine could not be downloaded. Check the connection and try again.');
    });
  if (!response.ok) throw new Error('The PDF engine could not be downloaded. Check the connection and try again.');
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * One of the PDF engine's files, from the device if it is stored there.
 *
 * The page and the PDF worker may want the same file at the same moment. Chrome can fail the second of two
 * simultaneous downloads of a file this large, so everyone waits in line for a file, in every window.
 */
export async function engineFile(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const work = async () => {
    const cache = await openCache();
    const stored = await cache?.match(url);
    if (stored) return new Uint8Array(await stored.arrayBuffer());
    const bytes = await load(url);
    const type = url.endsWith('.wasm') ? 'application/wasm' : 'font/otf';
    await cache?.put(url, new Response(bytes, { headers: { 'Content-Type': type } })).catch(() => {}); // No space: it still works online.
    return bytes;
  };
  return navigator.locks ? navigator.locks.request(`modulo-engine:${url}`, work) : work();
}

/** Downloads what isn't stored yet, and removes what an older version left behind. */
export async function storeEngine(urls: string[]): Promise<void> {
  const cache = await openCache();
  if (!cache) return;
  for (const url of urls) if (!(await cache.match(url))) await engineFile(url);
  const wanted = new Set(urls.map((url) => new URL(url, location.href).href));
  for (const request of await cache.keys()) if (!wanted.has(request.url)) await cache.delete(request);
}
