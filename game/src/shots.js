// Screenshot scenes: each one plays the real rules forward from a fresh
// world for a fixed number of steps, so the frame is what a short game
// really looks like — and the same seed always gives the same frame.
//   ?shot=cover  — the 12 T ball mid-swing THROUGH the 40 m tower (dead
//                  centre, ~15 m/s), deep charge going off beside it,
//                  tower 66% down, glass + sparks everywhere
//   ?shot=quake  — Twin Skybridge mid-M6.2, ball ON the bridge deck, a
//                  hanger cut and sparking, stress heat on the lower beams,
//                  seismic dust jetting from the foundations
//   ?shot=chain  — Cascade Yard in slow-mo, first tower toppled onto the
//                  second, ball still at ~14 m/s, barrels going off down
//                  the chain
//   ?shot=tools  — build mode: the 40 m tower intact, a fresh beam snapped
//                  in, swing arc drawn, six tool cards, clean buttons
import { GROUND_Y } from './config.js';
import { MODE_BUILD, MODE_TEST, parkedBall } from './world.js';
import { placeAnchor, placeSpan } from './parts.js';

const STEP = 1 / 60;

/** Step the world N fixed steps. */
function run(world, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) world.step(STEP);
}

export function stageShot(name, world, ui = null) {
  world.reset();
  if (name === 'quake') {
    world.reset('skybridge');
    world.startTest();
    // Let the ball swing most of the way in FIRST — a timber-weak deck
    // would shatter from the quake alone before the ball arrives, so the
    // quake only fires once the ball is about to land on the bridge.
    // Freeze just as the ball lands on the deck, the hanger is cut and
    // the deck charge goes off: deck intact and readable, ball ON it.
    run(world, 1.55);
    world.triggerQuake();
    run(world, 0.15);
    // Cut the hanger holding the deck's centre to the left tower-top: its
    // midpoint is ~(491, 398). The deck sags under the ball on purpose.
    world.engine.cutAt(491, 398);
    // Freeze at 1.90 s: the ball is landing on the deck, the cut sparks
    // are flying, the tower charges go off on the towers.
    run(world, 0.20);
    // Stress heatmap, frozen at the quake's peak sway: the lower beams of
    // both towers glow yellow-red. Set by POSITION, not beam index, so a
    // layout change cannot silently heat the wrong beams.
    for (const beam of world.engine.beams) {
      const a = world.engine.points[beam.a]; const b = world.engine.points[beam.b];
      const midX = (a.x + b.x) / 2; const midY = (a.y + b.y) / 2;
      const inTower = (midX > 230 && midX < 366) || (midX > 884 && midX < 1020);
      if (!inTower || midY < GROUND_Y - 3 * 70) continue;
      beam.strain = midY > GROUND_Y - 70 ? 0.09 : midY > GROUND_Y - 140 ? 0.07 : 0.05;
    }
    return MODE_TEST;
  }
  if (name === 'chain') {
    world.reset('cascade');
    world.startTest();
    // Real time until the ball is plowing through the tall tower at ~14
    // m/s and the first charges have gone off, then a SHORT slow-mo beat:
    // slow-mo steps advance the pendulum's phase faster per sim-second,
    // so a long slow-mo would fling the ball clean past the yard — half a
    // second is enough to freeze the tall tower toppling onto the middle
    // one while the chain walks on down the yard.
    run(world, 2.05);
    world.slowmo = true;
    run(world, 0.5);
    return MODE_TEST;
  }
  if (name === 'tools') {
    // Build mode, alive: the 40 m tower intact, a fresh beam snapped in
    // at 6.0 m, the swing arc drawn, strain warm on a few beams.
    world.reset('tower40');
    const x0 = 520; const x1 = 760; const top = GROUND_Y - 8 * 70;
    // A fresh beam snapped onto the tower's top-left corner, extending
    // left into open sky, held mid-placement: no settle steps, so it stays
    // exactly where the player put it.
    placeSpan(world, 'steel', x0, top, x0 - 84, top);
    // The heatmap is live strain: set AFTER any settle steps, or the
    // solver's decay would wash it out before the frame freezes.
    world.engine.beams.forEach((b, i) => {
      if (i % 4 === 0) b.strain = 0.055;
      else if (i % 4 === 1) b.strain = 0.075;
    });
    if (ui) {
      ui.selected = 'steel';
      ui.preset = 'tower40';
      // A ghost preview mid-drag: the next beam, 6.0 m long, continuing
      // left from the snapped beam's free end — clear of the tab row.
      ui.drag = { kind: 'steel', sx: x0 - 84, sy: top, x: x0 - 168, y: top };
      ui.mouse = { x: x0 - 168, y: top };
    }
    world.mode = MODE_BUILD;
    return MODE_BUILD;
  }
  // Cover: the ball smashes THROUGH the 40 m tower. It reaches the
  // tower's centre (~640, 425) at ~2.1 s doing ~15 m/s — freeze at 2.20 s,
  // while the first two charges are flashing, the tower is 66% down and
  // shards fill the air. (2.25 s adds two more flashes, but one charge
  // lands on the ground far left and reads as a stray starburst.)
  world.reset('tower40');
  world.startTest();
  run(world, 2.20);
  return MODE_TEST;
}
