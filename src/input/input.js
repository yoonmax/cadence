// Turns keys, touches and clicks into lane presses stamped with the browser's own event time.

const ARROWS = { ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3 };

export class Input {
  constructor(surface, settings) {
    this.surface = surface;
    this.settings = settings;
    this.enabled = false;
    this.pointers = new Map();
    this.keysDown = new Map();
    this.onPress = () => {};
    this.onRelease = () => {};
    this.laneAt = () => -1;
    // True while a sheet is open: its sliders and buttons have the keyboard to themselves.
    this.covered = () => false;
    // Asked when a finger slides across keys: may this lane be sounded by sliding?
    this.canSlide = () => false;
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keyUp(e));
    window.addEventListener('blur', () => this.releaseAll());
    surface.addEventListener('pointerdown', (e) => this.pointerDown(e));
    surface.addEventListener('pointermove', (e) => this.pointerMove(e));
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => this.pointerUp(e));
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    surface.addEventListener('touchstart', (e) => this.enabled && e.preventDefault(), { passive: false });
  }

  laneForKey(code) {
    const own = this.settings.keys.indexOf(code);
    return own >= 0 ? own : (ARROWS[code] ?? -1);
  }

  stamp(event) {
    const now = performance.now();
    const at = event.timeStamp;
    // Some engines have reported epoch or zero stamps; fall back rather than misjudge.
    return at > 0 && at <= now + 5 && now - at < 500 ? at : now;
  }

  keyDown(event) {
    if (!this.enabled || this.covered() || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    const lane = this.laneForKey(event.code);
    if (lane < 0) return;
    event.preventDefault();
    this.keysDown.set(event.code, lane);
    this.onPress(lane, this.stamp(event), 'key');
  }

  keyUp(event) {
    const lane = this.keysDown.get(event.code);
    if (lane === undefined) return;
    this.keysDown.delete(event.code);
    this.lift(lane, this.stamp(event));
  }

  pointerDown(event) {
    if (!this.enabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const lane = this.laneAt(event.clientX, event.clientY);
    if (lane < 0) return;
    event.preventDefault();
    this.pointers.set(event.pointerId, lane);
    this.onPress(lane, this.stamp(event), event.pointerType);
  }

  pointerMove(event) {
    const from = this.pointers.get(event.pointerId);
    if (from === undefined || !this.enabled) return;
    const lane = this.laneAt(event.clientX, event.clientY);
    if (lane < 0 || lane === from || !this.canSlide(lane, this.stamp(event))) return;
    this.pointers.set(event.pointerId, lane);
    this.lift(from, this.stamp(event));
    this.onPress(lane, this.stamp(event), 'slide');
  }

  pointerUp(event) {
    const lane = this.pointers.get(event.pointerId);
    if (lane === undefined) return;
    this.pointers.delete(event.pointerId);
    this.lift(lane, this.stamp(event));
  }

  // Two fingers or a finger and a key may share a lane; release on the last one.
  lift(lane, time) {
    if ([...this.keysDown.values()].includes(lane) || [...this.pointers.values()].includes(lane)) return;
    this.onRelease(lane, time);
  }

  releaseAll() {
    const lanes = new Set([...this.keysDown.values(), ...this.pointers.values()]);
    this.keysDown.clear();
    this.pointers.clear();
    const now = performance.now();
    lanes.forEach((lane) => this.onRelease(lane, now));
  }
}
