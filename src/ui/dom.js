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
  const title = node.querySelector('h1, h2');
  if (title) {
    title.id ||= `${name}-title`;
    node.setAttribute('aria-labelledby', title.id);
  }
  node.addEventListener('pointerdown', (e) => {
    if (e.target === node) node.close();
  });
  return node;
}

// A labelled slider. `set(value)` moves it without applying anything.
export function slider(label, { min, max, step, value, format = String, apply }) {
  const output = h('output', format(value));
  const input = h('input', { type: 'range', min, max, step, 'aria-label': label });
  input.value = value;
  const paint = () => {
    const v = Number(input.value);
    output.textContent = format(v);
    input.setAttribute('aria-valuetext', format(v));
    input.style.setProperty('--at', `${((v - min) / (max - min)) * 100}%`);
  };
  input.addEventListener('input', () => {
    paint();
    apply(Number(input.value));
  });
  paint();
  const node = h('label.row', h('span', label), input, output);
  node.set = (v) => {
    input.value = v;
    paint();
  };
  return node;
}

// One of a few. Options are names, or [id, name] pairs. Arrow keys move between them.
export function choice(label, options, { read, write }) {
  const pairs = options.map((o) => (Array.isArray(o) ? o : [o, o]));
  const pick = (i) => {
    write(pairs[i][0]);
    paint();
  };
  const buttons = pairs.map(([, name], i) => h('button.option', { type: 'button', role: 'radio', onclick: () => pick(i) }, name));
  const paint = () => {
    const at = Math.max(0, pairs.findIndex(([id]) => id === read()));
    buttons.forEach((b, i) => {
      b.setAttribute('aria-checked', String(i === at));
      b.tabIndex = i === at ? 0 : -1;
    });
  };
  const group = h('div.options', { role: 'radiogroup', 'aria-label': label }, buttons);
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const next = (buttons.indexOf(e.target) + step + buttons.length) % buttons.length;
    pick(next);
    buttons[next].focus();
  });
  paint();
  const node = h('div.row', h('span', label), group);
  node.sync = paint;
  return node;
}

export function toggle(label, { read, write, line = '' }) {
  const button = h('button.toggle', { type: 'button', role: 'switch', 'aria-label': label, onclick: () => {
    write(!read());
    paint();
  } }, h('i'));
  const paint = () => button.setAttribute('aria-checked', String(Boolean(read())));
  paint();
  const node = h('div.row', h('span', label, line && h('small', line)), button);
  node.sync = paint;
  return node;
}
