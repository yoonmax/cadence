import { grouped, percent } from './dom.js';

const W = 1200;
const H = 1500;

// Renders the finished ring as a poster and downloads it.
export async function exportImage(stage, { info, level, summary }) {
  const { renderer, portrait } = stage;
  const { width, height, ratio } = renderer;
  const board = document.createElement('canvas');
  board.width = W;
  board.height = H;
  const pen = board.getContext('2d');
  const ring = { x: W / 2, y: 620, radius: 430, alpha: 1, full: 0, reveal: 1.1, swell: 0, turn: 0, time: stage.time, tintA: stage.tintA, tintB: stage.tintB, strands: 30, weight: 1.6 };
  renderer.resize(W, H, 1);
  renderer.drawSky({ time: stage.time, energy: 0.5, hush: 0, tintA: stage.tintA, tintB: stage.tintB, focus: [W / 2, 620] });
  renderer.drawRing(ring);
  // Copy before the frame ends: the drawing buffer is not preserved.
  pen.drawImage(renderer.canvas, 0, 0);
  renderer.resize(width, height, ratio);
  stage.frame(0, 0);
  portrait.renderer.ringDirty = true;
  const text = (value, size, y, weight = 500, alpha = 1) => {
    pen.font = `${weight} ${size}px "Outfit Variable", system-ui, sans-serif`;
    pen.fillStyle = `rgba(237, 243, 250, ${alpha})`;
    pen.textAlign = 'center';
    pen.fillText(value, W / 2, y);
  };
  text(summary.rank, 190, 684, 400);
  text(info.title, 62, 1240);
  text(info.composer, 30, 1290, 400, 0.7);
  text(`${grouped(summary.score)} points, ${percent(summary.accuracy)} on ${level}`, 30, 1362, 400, 0.85);
  text('cadence.', 30, 1440, 600, 0.6);
  const blob = await new Promise((resolve) => { board.toBlob(resolve, 'image/png'); });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `cadence-${info.id}-${level}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
