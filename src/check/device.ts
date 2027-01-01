export async function describeDevice(): Promise<string> {
  const installed = matchMedia('(display-mode: standalone)').matches;
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  const persisted = await navigator.storage?.persisted?.().catch(() => undefined);
  return [
    installed ? 'opened from the Home Screen' : 'opened in a browser tab',
    `${innerWidth}×${innerHeight} at ${devicePixelRatio}x`,
    `${navigator.maxTouchPoints} touch points`,
    estimate?.quota ? `storage quota ${Math.round(estimate.quota / 1e9)} GB` : 'storage quota unknown',
    `persistent storage ${persisted ? 'on' : 'off'}`,
    `off-screen skipping ${CSS.supports('content-visibility', 'auto') ? 'supported' : 'NOT supported'}`,
    navigator.userAgent,
  ].join(', ');
}
