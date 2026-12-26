import { dialog, h } from './dom.js';

export function creditsDialog(songs) {
  const link = (text, href) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const node = dialog('credits',
    h('header', h('h2', 'credits'), h('button.quiet', { type: 'button', onclick: () => node.close() }, 'done')),
    h('h3', 'recordings'),
    h('p.fine', 'Music provided by NoCopyrightSounds. These are the original releases, each from its opening to the end of its first drop.'),
    h('ul', songs.filter((s) => s.recording).map(({ title, composer, source }) => h('li',
      h('strong', `${composer}, ${title}`), h('span', link('NCS release', source.url), '.')))),
    h('h3', 'scores'),
    h('ul', songs.filter((s) => !s.recording).map(({ title, composer, source }) => h('li',
      h('strong', `${title}, ${composer}`),
      h('span', link(source.site ?? 'Mutopia Project', source.url), `, ${source.by ?? (source.site ? 'arranged' : 'typeset')} by ${source.editor}. `,
        source.licenseUrl ? link(source.license, source.licenseUrl) : source.license, '.')))),
    h('p.fine', 'The popular songs are in the public domain in the United States; some are still protected elsewhere. The scores were excerpted, some verses were repeated or transposed, and they were given tempo, dynamics and pedaling and arranged for four keys. Song data is shared under CC BY-SA 2.5 for both Moonlight movements, CC BY-SA 3.0 for the Nocturne in E♭, Winter and Summer, and CC BY-SA 4.0 for both Rachmaninoff preludes.'),
    h('h3', 'piano'),
    h('p.fine', link('Salamander Grand Piano V3', 'https://archive.org/details/SalamanderGrandPianoV3'), ' by Alexander Holm, a Yamaha C5 recorded at sixteen touches. ',
      link('CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/'), '. Samples were tuned, trimmed and mixed; many of the interface sounds come from its keys, pedals and strings.'),
    h('h3', 'other sounds'),
    h('p.fine', 'Crotale by SamuelGremaud, wooden clicks by BenjaminNelan and glassy click by Duisterwho, from ', link('Freesound', 'https://freesound.org/'), ', given to the public domain under ',
      link('CC0', 'https://creativecommons.org/publicdomain/zero/1.0/'), '. The remaining touches, swells and chimes were generated for this game with ElevenLabs Sound Effects.'),
    h('h3', 'type'),
    h('p.fine', link('Outfit', 'https://github.com/Outfitio/Outfit-Fonts'), ' by The Outfit Project Authors, SIL Open Font License 1.1.'));
  return node;
}
