/**
 * Keeps the app as tall as the part of the window that can be seen. On an iPad the on-screen keyboard covers
 * the page instead of shrinking it, and Safari may scroll the whole page to show the cursor.
 */
export function followViewport(): void {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const update = () => {
    if (viewport.scale > 1.01) return; // Zoomed in with two fingers: leave everything where it is.
    document.documentElement.style.setProperty('--visible-height', `${viewport.height}px`);
    if (window.scrollY) window.scrollTo(0, 0);
  };
  viewport.addEventListener('resize', update);
  viewport.addEventListener('scroll', update);
  update();
}
