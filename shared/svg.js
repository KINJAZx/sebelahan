const NS = 'http://www.w3.org/2000/svg';
export const node = (name, attrs, ...kids) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids); return e;
};
/** Bentuk datar: [d, isi] atau [d, garis, tebal]. */
export const shapes = (list) => list.map(([d, fill, w]) => node('path', w ? { d, fill: 'none', stroke: fill, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } : { d, fill }));
export const disc = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
