// The badge with a car's performance class (D, C, B, A, S): the letter says it, the colour only helps.
export function classBadge(de) {
  const el = document.createElement('span');
  el.className = 'class-badge';
  el.setAttribute('role', 'img');
  return {
    el,
    show(id) {
      el.textContent = id;
      el.dataset.class = id;
      el.title = (de ? 'Leistungsklasse ' : 'Performance class ') + id;
      el.setAttribute('aria-label', el.title);
    }
  };
}
