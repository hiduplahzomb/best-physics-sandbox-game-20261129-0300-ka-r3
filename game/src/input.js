// Input: mouse + keyboard. Build mode drags lay parts between snap points;
// test mode drags fling the ball or a live part. Right-click is the cable
// cutter live, the eraser in build mode. Space releases the ball, Q fires
// the M6.2 quake, Shift holds 0.2x slow motion, R resets the yard.
import { FIELD, GROUND_Y, PART_ORDER } from './config.js';
import { MODE_BUILD, MODE_RESULT, MODE_TEST } from './world.js';

const TABS = [
  { id: 'tower40', x: 415, w: 144 },
  { id: 'skybridge', x: 567, w: 144 },
  { id: 'cascade', x: 719, w: 144 },
];
const BUTTONS = [
  { id: 'release', x: 1030, y: 14, w: 234, h: 38 },
  { id: 'quake', x: 1030, y: 58, w: 234, h: 38 },
];
const CARDS_Y = 716; const CARDS_H = 64;

export class Input {
  constructor(canvas, world, ui) {
    this.canvas = canvas;
    this.world = world;
    this.ui = ui;
    this.drag = null;   // {mode:'part'|'ball'|'part-live', ...}
    this.downAt = null;
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
  }

  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (FIELD.width / r.width),
      y: (e.clientY - r.top) * (FIELD.height / r.height),
    };
  }

  hitButton(p) {
    return BUTTONS.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  }

  hitTab(p) {
    if (p.y < 14 || p.y > 48) return null;
    return TABS.find(t => p.x >= t.x && p.x <= t.x + t.w);
  }

  hitCard(p) {
    if (p.y < CARDS_Y || p.y > CARDS_Y + CARDS_H) return null;
    const cw = 152; const gap = 8;
    const total = 6 * cw + 5 * gap;
    const x0 = Math.round((FIELD.width - total) / 2);
    for (let i = 0; i < 6; i++) {
      const x = x0 + i * (cw + gap);
      if (p.x >= x && p.x <= x + cw) return PART_ORDER[i];
    }
    return null;
  }

  onDown(e) {
    const p = this.pos(e);
    const world = this.world;
    if (e.button === 2) { // right-click: cut live, erase in build mode
      const cut = world.engine.cutAt(p.x, p.y);
      if (!cut && world.mode === MODE_BUILD) this.eraseAt(p.x, p.y);
      return;
    }
    if (e.button !== 0) return;
    const btn = this.hitButton(p);
    if (btn) {
      if (btn.id === 'release') this.release();
      else world.triggerQuake();
      return;
    }
    const tab = this.hitTab(p);
    if (tab) { world.reset(tab.id); this.ui.preset = tab.id; return; }
    const card = this.hitCard(p);
    if (card) { this.ui.selected = card; return; }
    if (world.mode === MODE_RESULT) { world.reset(world.preset); return; }
    // Grab the ball first — it is the biggest toy in the yard.
    const bp = world.engine.points[world.engine.ball];
    if (bp && Math.hypot(p.x - bp.x, p.y - bp.y) < 52) {
      if (world.mode === MODE_BUILD) world.startTest();
      world.engine.releaseBall();
      this.drag = { mode: 'ball', moved: false };
      this.downAt = p;
      return;
    }
    // Grab a live part mid-test to fling it.
    if (world.mode === MODE_TEST) {
      const idx = this.nearestPoint(p.x, p.y, 26);
      if (idx >= 0) { this.drag = { mode: 'part-live', idx, moved: false }; return; }
    }
    // Otherwise: start laying a part (build mode only).
    if (world.mode === MODE_BUILD) {
      this.drag = { mode: 'part', sx: p.x, sy: p.y, moved: false };
      this.ui.drag = { kind: this.ui.selected, sx: p.x, sy: p.y, x: p.x, y: p.y };
    }
    this.downAt = p;
  }

  onMove(e) {
    const p = this.pos(e);
    // Track the last pointer delta: the fling velocity on release.
    this.lastMove = this.ui.mouse
      ? { dx: p.x - this.ui.mouse.x, dy: p.y - this.ui.mouse.y } : { dx: 0, dy: 0 };
    this.ui.mouse = p;
    const world = this.world;
    if (!this.drag) return;
    this.drag.moved = true;
    if (this.drag.mode === 'ball') {
      const bp = world.engine.points[world.engine.ball];
      if (!bp) return;
      // Drag the ball like a slingshot: it follows the cursor, held.
      bp.x = p.x; bp.y = p.y; bp.px = p.x; bp.py = p.y;
    } else if (this.drag.mode === 'part-live') {
      const q = world.engine.points[this.drag.idx];
      if (q && q.invMass > 0) { q.x = p.x; q.y = p.y; q.px = p.x; q.py = p.y; }
    } else if (this.drag.mode === 'part') {
      this.ui.drag = { kind: this.ui.selected, sx: this.drag.sx, sy: this.drag.sy, x: p.x, y: p.y };
    }
  }

  onUp(e) {
    const p = this.pos(e);
    const world = this.world;
    const drag = this.drag;
    this.drag = null;
    if (!drag) return;
    if (drag.mode === 'ball') {
      // Let go: fling with the last pointer flick.
      const bp = world.engine.points[world.engine.ball];
      const d = this.lastMove || { dx: 0, dy: 0 };
      if (bp) { bp.px = bp.x - d.dx * 1.5; bp.py = bp.y - d.dy * 1.5; }
    } else if (drag.mode === 'part-live') {
      const q = world.engine.points[drag.idx];
      const d = this.lastMove || { dx: 0, dy: 0 };
      if (q) { q.px = q.x - d.dx * 1.5; q.py = q.y - d.dy * 1.5; }
    } else if (drag.mode === 'part') {
      const kind = this.ui.selected;
      const len = Math.hypot(p.x - drag.sx, p.y - drag.sy);
      this.ui.drag = null;
      if (len < 18) {
        // A tap places a single part: a barrel, or an anchor bolt.
        if (kind === 'barrel') world.placeBarrelAt(p.x, p.y);
        else if (kind === 'anchor') world.placeSpan('anchor', p.x, GROUND_Y, p.x, p.y);
        return;
      }
      // Snap the span to the nearest 0.5 m grid for clean rigs.
      const snap = (v) => Math.round(v / 7) * 7;
      world.placeSpan(kind, snap(drag.sx), snap(drag.sy), snap(p.x), snap(p.y));
    }
  }

  eraseAt(x, y) {
    const world = this.world;
    let best = -1; let bestD = 18;
    world.engine.beams.forEach((b, i) => {
      if (b.broken) return;
      const a = world.engine.points[b.a]; const c = world.engine.points[b.b];
      const d = Math.hypot(x - (a.x + c.x) / 2, y - (a.y + c.y) / 2);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) world.engine.breakBeam(best, 'erase');
  }

  nearestPoint(x, y, tol) {
    let best = -1; let bestD = tol;
    this.world.engine.points.forEach((p, i) => {
      if (p.invMass === 0) return;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  release() {
    const world = this.world;
    if (world.mode === MODE_RESULT) { world.reset(world.preset); return; }
    if (world.mode === MODE_BUILD) world.startTest();
  }

  onKey(e, down) {
    const world = this.world;
    if (e.key === 'Shift') { this.ui.slowmo = down; world.slowmo = down; }
    if (!down) return;
    if (e.code === 'Space') { e.preventDefault(); this.release(); }
    else if (e.key === 'q' || e.key === 'Q') world.triggerQuake();
    else if (e.key === 'r' || e.key === 'R') world.reset(world.preset);
    else if (e.key === 'x' || e.key === 'X') {
      // Drop a live barrel at the cursor, mid-test.
      if (world.mode === MODE_TEST && this.ui.mouse) {
        world.placeBarrelAt(this.ui.mouse.x, this.ui.mouse.y);
      }
    } else if (/^[1-6]$/.test(e.key)) {
      // Keys 1-6 pick a part.
      this.ui.selected = PART_ORDER[Number(e.key) - 1];
    }
  }
}
