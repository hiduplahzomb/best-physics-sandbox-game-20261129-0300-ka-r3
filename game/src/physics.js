// Hand-rolled verlet physics: points, distance beams with per-material
// break strain, tension-only cables, a 12-tonne pendulum ball, TNT barrels
// with chain fuses, and a magnitude-6.2 quake that moves the ground itself.
// DOM-free on purpose: the same file runs in Node for smoke tests.
// Every step returns an event list the world turns into particles, sound
// and hit-stop — the engine itself never draws or plays anything.
import { GROUND_Y, PHYSICS } from './config.js';
import { mulberry32 } from './random.js';

const BALL_R = 34;

export class Engine {
  constructor(seed = 20261129) {
    this.rng = mulberry32(seed);
    this.points = [];   // {x,y,px,py,invMass,ground:boolean}
    this.beams = [];    // {a,b,rest,material,broken,strain}
    this.cables = [];   // {a,b,rest,broken}
    this.barrels = [];  // {p, r, fuse, gone}
    this.ball = -1;     // point index of the wrecking ball, -1 = none
    this.pivot = -1;    // static pivot point index (crane jib)
    this.ballCable = -1;// cable index ball<->pivot
    this.parked = false;
    this.quake = null;  // {t, duration, magnitude}
    this.time = 0;
    this.events = [];
  }

  addPoint(x, y, invMass = 1, ground = false) {
    this.points.push({ x, y, px: x, py: y, invMass, ground, baseX: x });
    return this.points.length - 1;
  }

  addBeam(a, b, material) {
    const p = this.points[a]; const q = this.points[b];
    const rest = Math.hypot(q.x - p.x, q.y - p.y);
    const beam = { a, b, rest, material, broken: false, strain: 0 };
    this.beams.push(beam);
    return this.beams.length - 1;
  }

  addCable(a, b) {
    const p = this.points[a]; const q = this.points[b];
    const rest = Math.hypot(q.x - p.x, q.y - p.y);
    const cable = { a, b, rest, broken: false };
    this.cables.push(cable);
    return this.cables.length - 1;
  }

  addBarrel(p, r = 16) {
    const barrel = { p, r, fuse: null, gone: false };
    this.barrels.push(barrel);
    return this.barrels.length - 1;
  }

  /** Light a barrel's fuse (no-op if it is already lit or gone). */
  lightFuse(i, seconds) {
    const barrel = this.barrels[i];
    if (!barrel || barrel.gone || barrel.fuse !== null) return;
    barrel.fuse = seconds;
  }

  rigBall(pivotX, pivotY, angle, cableLength) {
    this.pivot = this.addPoint(pivotX, pivotY, 0);
    const bx = pivotX + cableLength * Math.sin(angle);
    const by = pivotY + cableLength * Math.cos(angle);
    this.ball = this.addPoint(bx, by, 0); // parked: pinned until released
    this.parked = true;
    this.ballCable = this.addCable(this.pivot, this.ball);
    this.cables[this.ballCable].rest = cableLength;
    return this.ball;
  }

  releaseBall() {
    if (this.ball < 0 || !this.parked) return;
    this.points[this.ball].invMass = 1 / PHYSICS.ballMass;
    this.parked = false;
  }

  ballSpeedMs() {
    if (this.ball < 0) return 0;
    const p = this.points[this.ball];
    // (x - px) is one substep of travel: divide by the substep length.
    const h = 1 / (60 * PHYSICS.substeps);
    const vx = (p.x - p.px) / h;
    const vy = (p.y - p.py) / h;
    return Math.hypot(vx, vy) / 14; // px/s -> m/s at 14 px/m
  }

  startQuake(magnitude = 6.2, duration = 3.2) {
    this.quake = { t: 0, duration, magnitude };
  }

  quakeOffset() {
    if (!this.quake) return 0;
    const q = this.quake;
    const decay = 1 - q.t / q.duration;
    return Math.sin(q.t * Math.PI * 2 * 2.1) * 14 * decay * (q.magnitude / 6.2);
  }

  /** Break the nearest cable/beam within `radius` px of (x, y). Returns the link or null. */
  cutAt(x, y, radius = 16) {
    let best = null; let bestD = radius;
    const scan = (list, kind) => {
      list.forEach((link, i) => {
        if (link.broken) return;
        const a = this.points[link.a]; const b = this.points[link.b];
        const d = distToSegment(x, y, a.x, a.y, b.x, b.y);
        if (d < bestD) { bestD = d; best = { kind, index: i, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
      });
    };
    scan(this.cables, 'cable');
    scan(this.beams, 'beam');
    if (!best) return null;
    if (best.kind === 'cable') this.cables[best.index].broken = true;
    else this.breakBeam(best.index, 'cut');
    this.events.push({ type: 'cut', x: best.x, y: best.y, kind: best.kind });
    return best;
  }

  breakBeam(i, cause = 'strain') {
    const beam = this.beams[i];
    if (beam.broken) return;
    beam.broken = true;
    const a = this.points[beam.a]; const b = this.points[beam.b];
    this.events.push({
      type: 'break', material: beam.material, cause,
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      ax: a.x, ay: a.y, bx: b.x, by: b.y,
    });
  }

  explodeBarrel(i, kick = 1) {
    const barrel = this.barrels[i];
    if (barrel.gone) return;
    barrel.gone = true;
    const p = this.points[barrel.p];
    const R = 300; // blast radius, px (~21 m)
    // The blast is a VELOCITY kick, so the position shift must scale with
    // the substep length: a fixed px shift would hit 5x harder in 0.2x
    // slow-mo (where the substep is 5x shorter) and launch the ball off
    // its arc. `kick` is 1 at full speed, 0.2 in slow-mo.
    for (const q of this.points) {
      if (q.invMass === 0) continue;
      const dx = q.x - p.x; const dy = q.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > R || d < 1) continue;
      const f = (1 - d / R) * 620 * q.invMass;
      q.px -= (dx / d) * f * (1 / 60) * kick;
      q.py -= (dy / d) * f * (1 / 60) * kick - 260 * q.invMass * (1 / 60) * kick;
    }
    this.events.push({ type: 'explode', x: p.x, y: p.y, r: barrel.r });
    // Chain fuse: neighbours catch within a beat — slow enough to watch
    // the chain walk across the yard (and slow enough that the 12 T ball
    // gets INTO the tower before the charges go off and throw it back),
    // fast enough to feel like one rolling blast.
    this.barrels.forEach((other, j) => {
      if (j === i || other.gone || other.fuse !== null) return;
      const q = this.points[other.p];
      if (Math.hypot(q.x - p.x, q.y - p.y) < 300) this.lightFuse(j, 0.35 + this.rng() * 0.25);
    });
  }

  step(dt) {
    this.events = [];
    const sub = PHYSICS.substeps;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) {
      this.time += h;
      this.integrate(h);
      for (let it = 0; it < PHYSICS.iterations; it++) {
        this.solveBeams();
        this.solveCables();
        this.solveBall();
        this.solveGround();
      }
      this.solveBallImpacts(h);
    }
    // Barrel fuses tick in whole steps, not substeps. The blast kick
    // scales with this step's length (dt*60 is 1 at full speed).
    const kick = dt * 60;
    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i];
      if (!b.gone && b.fuse !== null) {
        b.fuse -= dt;
        if (b.fuse <= 0) this.explodeBarrel(i, kick);
      }
    }
    if (this.quake) {
      this.quake.t += dt;
      if (this.quake.t >= this.quake.duration) this.quake = null;
    }
    return this.events;
  }

  integrate(h) {
    const g = PHYSICS.gravity * h * h;
    const off = this.quakeOffset();
    // The ground itself moves in a quake; anchored points ride it, and the
    // ground's acceleration throws every free point sideways (inertia):
    // a pseudo-force of -groundAccel, so the tower lags its own base.
    const groundVel = (off - (this.prevOff ?? off)) / Math.max(h, 1e-6);
    const groundAccel = (groundVel - (this.prevGroundVel ?? groundVel)) / Math.max(h, 1e-6);
    this.prevOff = off; this.prevGroundVel = groundVel;
    const shake = this.quake ? -groundAccel * 0.45 * h * h : 0;
    for (const p of this.points) {
      if (p.invMass === 0) {
        if (p.ground) { p.x = p.baseX + off; p.px = p.x; }
        continue;
      }
      const vx = (p.x - p.px) * PHYSICS.damping;
      const vy = (p.y - p.py) * PHYSICS.damping;
      p.px = p.x; p.py = p.y;
      p.x += vx + shake;
      p.y += vy + g;
    }
  }

  solveBeams() {
    for (let i = 0; i < this.beams.length; i++) {
      const beam = this.beams[i];
      if (beam.broken) continue;
      const a = this.points[beam.a]; const b = this.points[beam.b];
      const dx = b.x - a.x; const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1e-6;
      const strain = Math.abs(len - beam.rest) / beam.rest;
      beam.strain = Math.max(beam.strain * 0.92, strain);
      const limit = breakStrainFor(beam.material);
      if (strain > limit) { this.breakBeam(i, 'strain'); continue; }
      const diff = (len - beam.rest) / len;
      const w = a.invMass + b.invMass;
      if (w === 0) continue;
      const wa = a.invMass / w; const wb = b.invMass / w;
      a.x += dx * diff * wa; a.y += dy * diff * wa;
      b.x -= dx * diff * wb; b.y -= dy * diff * wb;
    }
  }

  solveCables() {
    for (const cable of this.cables) {
      if (cable.broken) continue;
      const a = this.points[cable.a]; const b = this.points[cable.b];
      const dx = b.x - a.x; const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1e-6;
      if (len <= cable.rest) continue; // cables only pull, never push
      const diff = (len - cable.rest) / len;
      const w = a.invMass + b.invMass;
      if (w === 0) continue;
      const wa = a.invMass / w; const wb = b.invMass / w;
      a.x += dx * diff * wa; a.y += dy * diff * wa;
      b.x -= dx * diff * wb; b.y -= dy * diff * wb;
    }
  }

  solveBall() {
    if (this.ball < 0) return;
    // The ball is a heavy circle: keep it out of the ground and the walls.
    const p = this.points[this.ball];
    if (p.y + BALL_R > GROUND_Y) {
      p.y = GROUND_Y - BALL_R;
      p.px += (p.x - p.px) * 0.25; // ground drag on the roll
    }
    if (p.x < BALL_R) { p.x = BALL_R; }
    if (p.x > 1280 - BALL_R) { p.x = 1280 - BALL_R; }
  }

  solveGround() {
    for (const p of this.points) {
      if (p.invMass === 0) continue;
      if (p.y > GROUND_Y) {
        p.y = GROUND_Y;
        p.px += (p.x - p.px) * PHYSICS.groundFriction * 0.2;
      }
      if (p.x < 4) p.x = 4;
      if (p.x > 1276) p.x = 1276;
    }
  }

  solveBallImpacts(h) {
    if (this.ball < 0 || this.parked) return;
    const bp = this.points[this.ball];
    const bvx = (bp.x - bp.px) / h; const bvy = (bp.y - bp.py) / h;
    const ballSpeed = Math.hypot(bvx, bvy);
    if (ballSpeed < 40) return;
    for (let i = 0; i < this.beams.length; i++) {
      const beam = this.beams[i];
      if (beam.broken) continue;
      const a = this.points[beam.a]; const b = this.points[beam.b];
      const { d, cx, cy, nx, ny } = closestOnSegment(bp.x, bp.y, a.x, a.y, b.x, b.y);
      const minD = BALL_R + 5;
      if (d >= minD) continue;
      // Push the beam's points out of the ball along the contact normal,
      // weighted by inverse mass — the 12 t ball barely notices, the beam does.
      const push = (minD - d);
      const w = a.invMass + b.invMass;
      if (w > 0) {
        const wa = a.invMass / w; const wb = b.invMass / w;
        a.x += nx * push * wa; a.y += ny * push * wa;
        b.x += nx * push * wb; b.y += ny * push * wb;
        // And shove their previous positions too: real impulse, not a nudge.
        // Scaled by the substep length (h*120 is 1 at full speed), so the
        // kick is the same velocity in slow-mo instead of 5x stronger.
        const imp = Math.min(ballSpeed / 60, 26) * 0.55 * (h * 120);
        a.px -= nx * imp * wa; a.py -= ny * imp * wa;
        b.px -= nx * imp * wb; b.py -= ny * imp * wb;
      }
      const along = Math.abs(bvx * nx + bvy * ny);
      const speedMs = along / 14;
      if (speedMs > 3) {
        this.events.push({ type: 'impact', x: cx, y: cy, speed: speedMs, material: beam.material });
        // A hard hit strains the beam toward snapping even before the
        // constraint solver sees the stretch.
        if (speedMs > 9 && beam.material === 'glass') this.breakBeam(i, 'impact');
        else if (speedMs > 14 && beam.material === 'timber') this.breakBeam(i, 'impact');
      }
    }
    // Barrels detonate on a solid hit from the ball. The fuse is short
    // but not instant (0.10 s): the ball gets a few px further in before
    // the charge goes off and throws it back.
    for (let i = 0; i < this.barrels.length; i++) {
      const barrel = this.barrels[i];
      if (barrel.gone || barrel.fuse !== null) continue;
      const q = this.points[barrel.p];
      if (Math.hypot(q.x - bp.x, q.y - bp.y) < BALL_R + barrel.r + 4 && ballSpeed / 14 > 4) {
        this.lightFuse(i, 0.10);
      }
    }
    // Loose points (rubble, snapped ends) get shoved out of the ball too.
    for (const q of this.points) {
      if (q.invMass === 0 || q === bp) continue;
      const dx = q.x - bp.x; const dy = q.y - bp.y;
      const d = Math.hypot(dx, dy);
      if (d < BALL_R + 3 && d > 0.01) {
        const push = (BALL_R + 3 - d);
        q.x += (dx / d) * push; q.y += (dy / d) * push;
      }
    }
  }
}

export function breakStrainFor(material) {
  switch (material) {
    case 'steel': return PHYSICS.steelBreakStrain;
    case 'timber': return PHYSICS.timberBreakStrain;
    case 'glass': return PHYSICS.glassBreakStrain;
    case 'anchor': return PHYSICS.anchorBreakStrain;
    default: return PHYSICS.steelBreakStrain;
  }
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const { d } = closestOnSegment(px, py, x1, y1, x2, y2);
  return d;
}

function closestOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1; const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1e-6;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + dx * t; const cy = y1 + dy * t;
  const ox = px - cx; const oy = py - cy;
  const d = Math.hypot(ox, oy) || 1e-6;
  return { d, cx, cy, nx: ox / d, ny: oy / d };
}
