// World: the three curated dioramas, build/test/result flow, scoring, the
// M6.2 quake, hit-stop + micro slow-mo, and the event fan-out into particles
// and sound. The physics lives in Engine; this file decides what exists.
import { CRANE, FIELD, GROUND_Y, M, PARTS, QUAKE_MAGNITUDE, QUAKE_SECONDS, TEST_SECONDS } from './config.js';
import { Engine } from './physics.js';
import { Particles } from './particles.js';

export const MODE_BUILD = 'build';
export const MODE_TEST = 'test';
export const MODE_RESULT = 'result';

const STEP = 1 / 60;

/** Where the parked ball sits, from the pivot, at a given swing angle. */
export function parkedBall(angle) {
  return {
    x: CRANE.pivotX + CRANE.cableLength * Math.sin(angle),
    y: CRANE.pivotY + CRANE.cableLength * Math.cos(angle),
  };
}

export class World {
  constructor(seed = 20261129) {
    this.seed = seed;
    this.particles = new Particles(seed);
    this.sounds = [];
    this.preset = 'tower40';
    this.mode = MODE_BUILD;
    this.testTime = 0;
    this.result = null;
    this.challengeResult = null;
    this.hitstop = 0;
    this.microSlow = 0;
    this.slowmo = false; // Shift, set by input
    this.firstImpact = false;
    this.quakeTrace = [];
    this.trail = [];
    this.reset('tower40');
  }

  // ---- construction helpers (the player's own placement functions) ----

  /** Nearest point within `tol` px, else a fresh free point. */
  nodeAt(x, y, tol = 26, invMass = 1, ground = false) {
    let best = -1; let bestD = tol;
    this.engine.points.forEach((p, i) => {
      if (p.ground !== ground) return;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) return best;
    return this.engine.addPoint(x, y, invMass, ground);
  }

  /** Snap a span between two points; returns the beam/cable index or -1. */
  placeSpan(kind, x0, y0, x1, y1) {
    const a = this.nodeAt(x0, y0);
    const b = this.nodeAt(x1, y1);
    if (a === b) return -1;
    if (kind === 'cable') return this.engine.addCable(a, b);
    if (kind === 'barrel') {
      const p = this.nodeAt((x0 + x1) / 2, (y0 + y1) / 2);
      return this.engine.addBarrel(p);
    }
    if (kind === 'anchor') {
      const g = this.engine.addPoint(x0, GROUND_Y, 0, true);
      return this.engine.addBeam(g, this.nodeAt(x1, y1), 'anchor');
    }
    return this.engine.addBeam(a, b, kind);
  }

  placeAnchor(x, y) {
    return this.engine.addPoint(x, y, 0, true);
  }

  placeBarrelAt(x, y) {
    const p = this.nodeAt(x, y);
    return this.engine.addBarrel(p);
  }

  get partCount() {
    return this.engine.beams.length + this.engine.cables.length + this.engine.barrels.length;
  }

  get brokenCount() {
    return this.engine.beams.filter(b => b.broken).length
      + this.engine.cables.filter(c => c.broken).length;
  }

  get explodedCount() {
    return this.engine.barrels.filter(b => b.gone).length;
  }

  /** % of the structure still where it was built. */
  get standingPct() {
    let total = 0; let standing = 0;
    this.engine.points.forEach((p, i) => {
      if (p.invMass === 0 || i === this.engine.ball) return;
      const s = this.initPos[i];
      if (!s) return; // placed by the player after the reset: not scored
      total++;
      if (Math.hypot(p.x - s.x, p.y - s.y) < 42) standing++;
    });
    return total === 0 ? 100 : Math.round(100 * standing / total);
  }

  get collapsePct() { return 100 - this.standingPct; }

  get tonnesWrecked() {
    return this.brokenCount * 0.35 + this.explodedCount * 0.5;
  }

  get ballSpeedMs() { return this.engine.ballSpeedMs(); }

  // ---- presets: three curated dioramas, nothing half-built ----

  reset(preset = this.preset) {
    this.preset = preset;
    this.engine = new Engine(this.seed);
    this.particles = new Particles(this.seed);
    this.sounds = [];
    this.mode = MODE_BUILD;
    this.testTime = 0;
    this.result = null;
    this.challengeResult = null;
    this.hitstop = 0; this.microSlow = 0; this.firstImpact = false;
    this.quakeTrace = [];
    this.trail = [];
    if (preset === 'skybridge') this.buildTwinSkybridge();
    else if (preset === 'cascade') this.buildCascadeYard();
    else this.buildTower40();
    this.rigCrane();
    this.initPos = this.engine.points.map(p => ({ x: p.x, y: p.y }));
    this.totalParts = this.partCount;
  }

  rigCrane() {
    this.engine.rigBall(CRANE.pivotX, CRANE.pivotY, CRANE.parkAngle, CRANE.cableLength);
    // Re-record init positions now the ball exists (ball is excluded anyway).
    this.initPos = this.engine.points.map(p => ({ x: p.x, y: p.y }));
  }

  /** A rectangular frame tower. `cols` columns, `floors` levels of `fh` px.
   * With `cross` true every bay gets X-bracing (both diagonals), so the
   * frame reads as a solid building, not a radio mast. */
  frameTower(x0, x1, cols, floors, fh, baseY, mats, cross = false) {
    const xs = [];
    for (let c = 0; c < cols; c++) xs.push(x0 + (c * (x1 - x0)) / (cols - 1));
    const rows = [];
    for (let f = 0; f <= floors; f++) {
      const y = baseY - f * fh;
      rows.push(xs.map(x => this.engine.addPoint(x, y, f === 0 ? 0 : 1, f === 0)));
    }
    for (let f = 0; f < floors; f++) {
      for (let c = 0; c < cols; c++) {
        this.engine.addBeam(rows[f][c], rows[f + 1][c], mats.vertical(f, c));
      }
      for (let c = 0; c < cols - 1; c++) {
        // One horizontal per bay at the TOP of each floor…
        this.engine.addBeam(rows[f + 1][c], rows[f + 1][c + 1], mats.horizontal(f + 1, c));
        this.engine.addBeam(rows[f][c], rows[f + 1][c + 1], mats.diagonal(f, c));
        if (cross) this.engine.addBeam(rows[f][c + 1], rows[f + 1][c], mats.diagonal(f, c));
      }
    }
    // …plus the base row, once.
    for (let c = 0; c < cols - 1; c++) this.engine.addBeam(rows[0][c], rows[0][c + 1], mats.horizontal(0, c));
    return rows;
  }

  buildTower40() {
    // 40 m, 8 floors of 5 m (70 px), FOUR columns across 240 px with
    // X-bracing and solid floor slabs (drawn by the renderer): 107 beams,
    // 4 TNT, 2 guy cables = 113 parts. Wide enough to read as a BUILDING.
    // The entry bay (floor 4, left/centre) is glass-braced, so the 12 T
    // ball smashes through it instead of stalling on the face; the entry
    // charge sits DEEP (column 2), so the ball is mid-tower when it blows.
    const rows = this.frameTower(520, 760, 4, 8, 70, GROUND_Y, {
      vertical: () => 'steel',
      horizontal: (f) => (f % 4 === 0 ? 'steel' : f % 2 === 0 ? 'timber' : 'glass'),
      diagonal: (f, c) => ((f >= 3 && f <= 5) ? 'glass' : (f + c) % 2 === 0 ? 'timber' : 'glass'),
    }, true);
    // TNT barrels embedded in key floors — NONE on the ball's entry face
    // (a face charge blows up on first contact and throws the ball back
    // out; the ball must be allowed IN). The floor-4 barrel sits deep on
    // the ball's entry path (column 2), so the ball punches 160 px into
    // the tower before the charge goes off — mid-tower, not at the face.
    this.engine.addBarrel(rows[2][1]);
    this.engine.addBarrel(rows[4][2]);
    this.engine.addBarrel(rows[5][3]);
    this.engine.addBarrel(rows[6][1]);
    // Guy cables from the top corners down to pad anchors.
    const aL = this.engine.addPoint(418, GROUND_Y, 0, true);
    const aR = this.engine.addPoint(862, GROUND_Y, 0, true);
    this.engine.addCable(rows[8][0], aL);
    this.engine.addCable(rows[8][3], aR);
  }

  buildTwinSkybridge() {
    // Two 5-floor towers (25 m) with a suspension bridge between them.
    // The left tower sits clear of the ball's parked position (412, 327).
    // Bridge towers are built stout — all-steel horizontals, steel
    // diagonals low down — so the quake stresses them (heatmap glow)
    // instead of shattering them the instant the deck is hit.
    const stout = {
      vertical: () => 'steel',
      horizontal: () => 'steel',
      diagonal: (f, c) => (f < 2 ? 'steel' : (f + c) % 2 === 0 ? 'timber' : 'glass'),
    };
    const left = this.frameTower(238, 358, 3, 5, 70, GROUND_Y, stout);
    const right = this.frameTower(892, 1012, 3, 5, 70, GROUND_Y, stout);
    // The bridge deck hangs at floor-4 height, mid-span sagging slightly.
    // Its ends ARE the towers' floor-4 corner points — never a separate
    // point joined by a zero-length tie beam (that snapped at t=0).
    const deckY = GROUND_Y - 4 * 70;
    const deck = [left[4][2]];
    for (let i = 1; i < 6; i++) {
      const px = 358 + i * ((892 - 358) / 6);
      const sag = Math.sin((i / 6) * Math.PI) * 26;
      // Heavy deck joints (mass 4): a light deck gets yanked apart by the
      // quake and launched sky-high by the ball — the bridge must sag and
      // break in place, not fly away. The barrels ride these joints.
      deck.push(this.engine.addPoint(px, deckY + sag, 0.25));
    }
    deck.push(right[4][0]);
    // All-steel deck: a timber deck shatters from the quake's shaking
    // alone, before the ball ever arrives — the bridge must survive the
    // quake until the ball lands on it.
    for (let i = 0; i < 6; i++) this.engine.addBeam(deck[i], deck[i + 1], 'steel');
    // Deck railing: posts up from every deck joint + a top rail, so the
    // bridge reads as a bridge, not a tightrope. The rail is real structure
    // — it sags and snaps with the deck.
    const rail = [];
    for (let i = 0; i <= 6; i++) {
      const d = this.engine.points[deck[i]];
      rail.push(this.engine.addPoint(d.x, d.y - 30, 0.25));
      this.engine.addBeam(deck[i], rail[i], 'steel');
    }
    for (let i = 0; i < 6; i++) this.engine.addBeam(rail[i], rail[i + 1], 'steel');
    // Main suspension cable tower-top -> tower-top, hangers down to deck.
    this.engine.addCable(left[5][2], right[5][0]);
    for (let i = 1; i < 6; i++) {
      this.engine.addCable(deck[i], i < 3 ? left[5][2] : right[5][0]);
    }
    // Two barrels, one on each tower at floor 2 — NEVER on the deck: a
    // deck charge gets yanked sky-high by the quake (via the hangers) and
    // by the ball, and detonates as a stray firework in the air. Tower
    // charges stay where they were built and go off on the towers.
    this.engine.addBarrel(left[2][1]);
    this.engine.addBarrel(right[2][1]);
  }

  buildCascadeYard() {
    // Three stepped structures, close enough that the first one's fall
    // reaches the second, and the second's reaches the third. LAYOUT IS
    // ARC-AWARE: the ball's swing bottoms out at (640, 432) and its arc
    // passes x=520 at y~407 — so the tall tower's left face sits at x=520
    // (a fast mid-height hit, ~14 m/s), the mid and low towers are only
    // 3 floors tall (tops at y=490, BELOW the arc), and nothing's top-left
    // corner clips the ball's path early at 3 m/s. The old layout put the
    // tall tower at x=460, where the slow ball clipped its top corner and
    // chain-detonated every barrel before it ever arrived.
    const tall = this.frameTower(520, 640, 3, 6, 70, GROUND_Y, {
      vertical: () => 'steel',
      horizontal: (f) => (f % 2 === 0 ? 'steel' : 'glass'),
      diagonal: (f, c) => ((f + c) % 2 === 0 ? 'timber' : 'glass'),
    });
    const mid = this.frameTower(700, 820, 3, 3, 70, GROUND_Y, {
      vertical: () => 'steel',
      horizontal: (f) => (f % 2 === 0 ? 'timber' : 'glass'),
      diagonal: () => 'timber',
    });
    const low = this.frameTower(880, 990, 3, 3, 70, GROUND_Y, {
      vertical: () => 'timber',
      horizontal: () => 'glass',
      diagonal: () => 'glass',
    });
    // Chain charges: a barrel in each structure's fall path. The tall
    // tower's entry charge sits at the CENTRE column (580, 420), not the
    // face — a face charge blows on first contact and throws the ball back
    // out before it ever gets in.
    this.engine.addBarrel(tall[2][1]);
    this.engine.addBarrel(tall[4][1]);
    this.engine.addBarrel(mid[2][1]);
    this.engine.addBarrel(mid[3][2]);
    this.engine.addBarrel(low[1][1]);
    // A timber plank bridge from the tall tower toward the middle one,
    // so the first collapse has something to land on.
    this.engine.addBeam(tall[3][2], mid[3][0], 'timber');
    this.engine.addBeam(tall[2][2], mid[2][0], 'timber');
  }

  // Backwards-compatible name for the default diorama.
  buildOpeningDiorama() { this.buildTower40(); }

  // ---- flow ----

  startTest() {
    if (this.mode === MODE_TEST) return;
    this.mode = MODE_TEST;
    this.testTime = 0;
    this.engine.releaseBall();
  }

  triggerQuake() {
    this.engine.startQuake(QUAKE_MAGNITUDE, QUAKE_SECONDS);
    this.sounds.push({ name: 'quake', gain: 1 });
  }

  step(dt) {
    if (this.mode === MODE_RESULT) return;
    // Hit-stop freezes the world for 80 ms on the first big impact; then
    // a 0.35x micro slow-mo rides out the first 0.8 s of the collapse.
    if (this.hitstop > 0) { this.hitstop -= dt; return; }
    let scale = 1;
    if (this.microSlow > 0) { this.microSlow -= dt; scale = 0.35; }
    else if (this.slowmo && this.mode === MODE_TEST) scale = 0.2;
    const scaled = Math.min(dt * scale, 0.05);
    const events = this.engine.step(scaled);
    this.particles.step(scaled);
    if (this.mode === MODE_TEST) this.testTime += scaled;
    // Ball trail for the swing arc (last ~1 s of positions).
    const bp = this.engine.points[this.engine.ball];
    if (bp) {
      this.trail.push({ x: bp.x, y: bp.y });
      if (this.trail.length > 60) this.trail.shift();
    }
    // Seismograph trace: ground offset while the quake runs, decay after.
    if (this.engine.quake) {
      this.quakeTrace.push(this.engine.quakeOffset());
      if (this.quakeTrace.length > 120) this.quakeTrace.shift();
    } else if (this.quakeTrace.length > 0) {
      this.quakeTrace.push(this.quakeTrace[this.quakeTrace.length - 1] * 0.9);
      if (this.quakeTrace.length > 120) this.quakeTrace.shift();
    }
    this.handleEvents(events);
    if (this.mode === MODE_TEST && this.testTime >= TEST_SECONDS) this.finishTest();
  }

  handleEvents(events) {
    for (const e of events) {
      if (e.type === 'break') {
        if (e.material === 'glass') this.particles.burstGlass(e.x, e.y, 16);
        else if (e.material === 'steel') this.particles.burstSparks(e.x, e.y, 12);
        else this.particles.burstDebris(e.x, e.y, 7);
        this.sounds.push({ name: e.material === 'glass' ? 'shatter' : 'snap', gain: 0.8 });
        // A beam snapping next to a barrel lights its fuse: collapses
        // chain through the charges, not just through direct ball hits.
        // The fuse is long (0.25 s) on purpose — the ball must be allowed
        // to punch INTO the tower before the charges throw it back out.
        this.engine.barrels.forEach((barrel, bi) => {
          if (barrel.gone || barrel.fuse !== null) return;
          const q = this.engine.points[barrel.p];
          if (Math.hypot(q.x - e.x, q.y - e.y) < 85) this.engine.lightFuse(bi, 0.25);
        });
      } else if (e.type === 'explode') {
        this.particles.flash(e.x, e.y, 75);
        this.sounds.push({ name: 'boom', gain: 1 });
      } else if (e.type === 'cut') {
        this.particles.burstCut(e.x, e.y);
        this.sounds.push({ name: 'cut', gain: 0.9 });
      } else if (e.type === 'impact') {
        if (e.speed > 8) this.particles.burstSparks(e.x, e.y, 8);
        if (e.speed > 5) this.sounds.push({ name: 'thud', gain: Math.min(1, e.speed / 16) });
        if (!this.firstImpact && e.speed > 12) {
          this.firstImpact = true;
          this.hitstop = 0.08;
          this.microSlow = 0.8;
        }
      }
    }
  }

  finishTest() {
    this.mode = MODE_RESULT;
    this.result = {
      standing: this.standingPct,
      collapse: this.collapsePct,
      tonnes: this.tonnesWrecked,
      parts: this.totalParts,
    };
  }

  get quakeActive() { return !!this.engine.quake; }

  get quakeMagnitude() { return this.engine.quake ? this.engine.quake.magnitude : 0; }
}

export { FIELD, GROUND_Y, M, PARTS };
