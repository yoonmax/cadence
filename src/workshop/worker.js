// Listens and writes the charts away from the main thread. One job, then it is let go.

import { analyze } from './analyze.js';
import { generate } from './chart.js';

self.onmessage = ({ data }) => {
  try {
    const analysis = analyze(data, (progress, label) => self.postMessage({ progress, label }));
    self.postMessage({ progress: 0.96, label: 'writing the charts' });
    const charts = data.chart === false ? null : generate(analysis);
    const buffers = [analysis.level.values.buffer, ...analysis.peaks.levels.flatMap(({ min, max }) => [min.buffer, max.buffer])];
    self.postMessage({ analysis, charts }, buffers);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
