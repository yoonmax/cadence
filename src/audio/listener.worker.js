import { listen } from './features.js';
import { stretch } from './stretch.js';

self.onmessage = ({ data: { id, task, given } }) => {
  try {
    if (task === 'stretch') {
      const slowed = stretch(given.channels, given.sampleRate, given.rate).map((c) => c.slice());
      self.postMessage({ id, result: slowed }, slowed.map((c) => c.buffer));
      return;
    }
    const track = listen(given);
    const buffers = ['bass', 'mid', 'treble', 'level', 'onset', 'energy', 'build'].map((name) => track[name].buffer);
    self.postMessage({ id, result: track }, buffers);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
