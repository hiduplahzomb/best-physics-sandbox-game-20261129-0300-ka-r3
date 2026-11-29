// WRECKWRIGHT: Site 7 — 40m Tower vs 12T Ball & M6.2 Quake.
// A night-shift physics sandbox: the page opens on the 40 m tower standing
// whole under floodlights, the 12-tonne ball already pulled back on its
// swing arc. One press of Space (or one drag of the ball) smashes it.
import { FIELD } from './config.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';
import { stageShot } from './shots.js';
import { World } from './world.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = new World(20261129);
const renderer = new Renderer(canvas);
const sounds = new SoundBank();
const ui = { selected: 'steel', drag: null, mouse: { x: 0, y: 0 }, slowmo: false, preset: 'tower40', hideHud: false };
new Input(canvas, world, ui);

// The first click or keypress unlocks procedural audio (browsers demand a
// gesture before any sound). Screenshots never gesture, so they stay silent
// and deterministic.
window.addEventListener('pointerdown', () => sounds.unlock());
window.addEventListener('keydown', () => sounds.unlock());

function resize() {
  renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
}
window.addEventListener('resize', resize);
resize();

// A ?shot=cover|quake|chain|tools URL stages a deterministic scene for
// screenshots. A plain open loads the 40 m tower, ready to smash.
const shot = new URLSearchParams(window.location.search).get('shot');
let staged = false;
if (shot) {
  stageShot(shot, world, ui);
  staged = true;
  ui.hideHud = shot === 'cover';
  document.title = `WRECKWRIGHT: Site 7 — ${shot} shot`;
} else {
  world.buildOpeningDiorama();
}

let last = performance.now();
let announced = '';
function frame(now) {
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!staged) world.step(dt); // staged scenes stay frozen at the chosen moment
  sounds.playQueued(world.sounds);
  renderer.render(world, ui);
  // Screen-reader status, updated only when the mode or score actually changes.
  const line = world.mode === 'test'
    ? `Test running. Collapse ${world.collapsePct} percent, ball ${world.ballSpeedMs.toFixed(0)} metres per second.`
    : world.mode === 'result' && world.result
      ? `Test complete. Collapse ${world.result.collapse} percent, ${world.result.tonnes.toFixed(1)} tonnes wrecked. Press Space to build more.`
      : 'Free sandbox. Drag to place parts, then press Space to swing the 12-tonne ball.';
  if (line !== announced) {
    announced = line;
    status.textContent = line;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

void FIELD;
