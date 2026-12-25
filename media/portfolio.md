# cadence. for the portfolio

**Summary**

cadence. — A minimalist rhythm game that turns familiar melodies into flowing light, tactile interactions, and precise musical timing.

**Files**

| File | Use |
| --- | --- |
| `cover.png` | Cover, 3200 × 2000, no interface text |
| `gameplay.webp` | Gameplay, 3200 × 2000 |
| `library.webp` | Song selection, 3200 × 2000 |
| `results.webp`, `menu.webp`, `mobile.webp` | Supporting screens |
| `gameplay.mp4` | Muted loop, 9 s, 1280 × 800, 60 fps |
| `gameplay-loop.webp` | Lighter loop for places that only take images |

Gameplay media shows the built-in autoplay, rendered frame by frame.

**Technical challenges**

- Keeping judgment on the audio clock: input timestamps, output latency, calibration, and pause and resume without drift
- Splitting public-domain scores into an accompaniment and a melody the player performs, without doubling notes
- Turning scores into four-key charts that follow melodic contour, meter and repeated motifs
- Making every note legible at a glance: straight lanes, lettered notes and a thread that stays tied to both of its notes
- Drawing frosted keys, light ribbons and melody rings in raw WebGL 2 at 60 frames per second
- Interruptible spring motion that behaves the same at every frame rate

**Built with** JavaScript, Web Audio, WebGL 2, Vite, Python

**Links**

- Play: https://cadence-game-green.vercel.app
- Source: https://github.com/yoonmax/cadence
