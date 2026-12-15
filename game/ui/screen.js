// The page as a game screen on a touch device: no zooming of the page (iOS ignores the viewport's
// user-scalable=no), and with the first touch the whole screen, lying down where the device allows it.
// A browser that knows neither (the iPhone has no full screen for a page) just keeps playing.

const stop = (e) => e.preventDefault();
for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
  document.addEventListener(type, stop, { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', stop, { passive: false });
let lastEnd = 0;
document.addEventListener('touchend', (e) => {
  if (e.timeStamp - lastEnd < 320 && !e.target.closest('button, a, input, select, textarea, [role=slider]')) e.preventDefault(); // the second tap of a double tap would zoom
  lastEnd = e.timeStamp;
}, { passive: false });

const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
let left = false; // somebody who left the full screen on purpose is not pulled back in
async function whole() {
  if (left || document.fullscreenElement) return;
  const el = document.documentElement;
  const ask = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!ask) return;
  try {
    await ask.call(el, { navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch {
    // refused (no gesture, an embedded page, a device that cannot turn): play on as it is
  }
}
if (touch) {
  document.addEventListener('pointerup', whole);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) left = true; });
}
