import { SKY } from '../shaders.js';

// The ground cadence. has always had: midnight blue with two slow fields of light.
export default {
  id: 'original',
  plain: true,
  scale: [1 / 3, 1 / 3, 1 / 3],
  bloom: 0,
  create(kit) {
    const sky = kit.pass(SKY);
    return { draw: (scene) => sky.draw(scene, { energy: scene.energy, focus: scene.focus }) };
  },
};
