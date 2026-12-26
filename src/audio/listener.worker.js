import { listen } from './features.js';

self.onmessage = ({ data: { id, given } }) => {
  try {
    const track = listen(given);
    const buffers = ['bass', 'mid', 'treble', 'level', 'onset', 'energy', 'build'].map((name) => track[name].buffer);
    self.postMessage({ id, track }, buffers);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
