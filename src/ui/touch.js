const HOVER = 'button, a, [role="option"]';
const PRESSED = '.quiet, .option, .toggle, .level, .icon, .inline';

// Small sounds under the pointer, the same everywhere: a notch in passing, a tap when pressed.
export function giveTouch(root, engine) {
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  let last = 0;
  let over = null;
  root.addEventListener('pointerover', (e) => {
    const target = e.target.closest?.(HOVER);
    if (target === over) return;
    over = target;
    const now = performance.now();
    if (!target || target.disabled || !fine.matches || e.pointerType !== 'mouse' || now - last < 70) return;
    last = now;
    engine.effect('notch', { level: 0.09 });
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest?.(PRESSED)) engine.effect('tap', { level: 0.3 });
  });
}
