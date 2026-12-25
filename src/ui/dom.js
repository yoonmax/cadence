// A tiny element builder: h('button.pill', { onclick }, 'begin')
export function h(spec, props = {}, ...children) {
  if (typeof props !== 'object' || props === null || props instanceof Node || Array.isArray(props)) {
    children.unshift(props);
    props = {};
  }
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name in node && name !== 'list' && name !== 'form') node[name] = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const clockTime = (seconds) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;
export const percent = (x) => `${(Math.floor(x * 1000) / 10).toFixed(1)}%`;
export const grouped = (n) => Math.round(n).toLocaleString('en-US');

const LABELS = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'space', Semicolon: ';', Comma: ',', Period: '.', Slash: '/', Quote: "'", BracketLeft: '[', BracketRight: ']' };

export function keyName(code) {
  if (LABELS[code]) return LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code.replace(/(Left|Right)$/, ' $1').toLowerCase();
}

export function dialog(name, ...children) {
  const node = h(`dialog.sheet.${name}`, {}, h('div.sheet-body', {}, ...children));
  node.addEventListener('pointerdown', (e) => {
    if (e.target === node) node.close();
  });
  return node;
}
