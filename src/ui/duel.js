import { dialog, grouped, h, percent } from './dom.js';

// Someone's performance, arrived by link. What it scored is worked out here, not read from it.
export function duelDialog({ entry, replay, onAccept }) {
  const { score, accuracy } = replay.summary;
  const node = dialog('duel',
    h('h2', 'someone left you a challenge'),
    h('p.lead', `${entry.title} by ${entry.composer}, on ${replay.level}. they made ${grouped(score)} points with ${percent(accuracy)} accuracy. their hands will play beside yours.`),
    h('button.pill.primary', { type: 'button', onclick: () => { node.close(); onAccept(); } }, h('span.pill-label', 'play it')),
    h('button.quiet', { type: 'button', onclick: () => node.close() }, 'not now'));
  node.addEventListener('close', () => node.remove());
  return node;
}
