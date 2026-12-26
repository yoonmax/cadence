// Slows music without lowering it, for practice. Short overlapping pieces of the sound are laid
// further apart, each nudged to where it best continues the one before (WSOLA).

const WINDOW = 0.044;    // seconds in each piece
const REACH = 0.012;     // how far a piece may be nudged

// rate 0.5 plays at half speed, so the result is twice as long. Time zero stays time zero.
export function stretch(channels, sampleRate, rate) {
  const size = Math.round((WINDOW * sampleRate) / 2) * 2;
  const hop = size / 2;
  const reach = Math.round(REACH * sampleRate);
  const frames = channels[0].length;
  const length = Math.ceil(frames / rate);
  const out = channels.map(() => new Float32Array(length + size));
  const shape = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / size));
  // Pieces are compared on a thinned mix of both sides, which is plenty to line up a wave.
  const thin = Math.max(1, Math.round(sampleRate / 12000));
  const mono = new Float32Array(Math.ceil(frames / thin));
  for (let i = 0; i < mono.length; i += 1) for (const c of channels) mono[i] += c[i * thin] / channels.length;
  const span = Math.floor(hop / thin);
  const search = Math.floor(reach / thin);
  let from = Math.round(hop * rate) - hop;
  for (let at = 0; at < length; at += hop) {
    // The middle of each piece, where it is loudest, is what lands on time.
    const ideal = Math.round((at + hop) * rate) - hop;
    if (at > 0) {
      const wanted = Math.round((from + hop) / thin);
      const middle = Math.round(ideal / thin);
      let best = -Infinity;
      let nudge = 0;
      for (let shift = -search; shift <= search; shift += 1) {
        const start = middle + shift;
        if (start < 0 || wanted < 0 || start + span >= mono.length || wanted + span >= mono.length) continue;
        let match = 0;
        let power = 1e-9;
        for (let i = 0; i < span; i += 2) {
          match += mono[wanted + i] * mono[start + i];
          power += mono[start + i] * mono[start + i];
        }
        const score = match / Math.sqrt(power) - Math.abs(shift) * 1e-6;
        if (score > best) {
          best = score;
          nudge = shift;
        }
      }
      from = ideal + nudge * thin;
    }
    for (let c = 0; c < channels.length; c += 1) {
      const source = channels[c];
      const target = out[c];
      for (let i = 0; i < size; i += 1) {
        // The very first half piece has nothing before it to fade from.
        const gain = at === 0 && i < hop ? 1 : shape[i];
        target[at + i] += (source[from + i] || 0) * gain;
      }
    }
  }
  return out.map((c) => c.subarray(0, length));
}
