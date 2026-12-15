// Reveal a new scene once, even when closing the menu and changing the
// ground happen together. Nothing in this layer consumes input or delays play.
export function sceneChanges() {
  const root = document.getElementById('game');
  const menu = document.getElementById('menu');
  const shop = document.getElementById('shop');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const curtain = document.createElement('div');
  curtain.className = 'scene-cut';
  curtain.setAttribute('aria-hidden', 'true');
  // Contain the oversize diagonal so focusing a dialog cannot scroll the game.
  const windowLayer = document.createElement('div');
  windowLayer.className = 'scene-window';
  windowLayer.append(curtain);
  root.append(windowLayer);
  let move;
  function reveal() {
    if (reduced.matches || document.hidden || !curtain.animate) return;
    if (move?.playState === 'running' && move.currentTime < 180) return;
    move?.cancel();
    move = curtain.animate([
      { transform: 'translateX(0) skewX(-16deg)' },
      { transform: 'translateX(106%) skewX(-16deg)' }
    ], { duration: 440, easing: 'cubic-bezier(.68,.02,.22,1)' });
  }
  // Start observing after the initial menu has opened.
  requestAnimationFrame(() => {
    const observer = new MutationObserver(reveal);
    for (const layer of [menu, shop]) observer.observe(layer, { attributes: true, attributeFilter: ['hidden'] });
  });
  return reveal;
}
