// Night-shift renderer: deep navy sky, two-layer parallax skyline with warm
// lit windows, floodlight cones on the tower, metallic rim light, cyan glass,
// hazard-yellow ball. The camera is LOCKED wide — the whole tower, the crane,
// the pad and the ball's swing arc are always in frame; nothing ever zooms.
// HUD is drawn in plain field coordinates: title top-left, preset tabs
// top-centre, action buttons top-right, meters right, six tool cards along
// the bottom. The three zones never touch.
import { CRANE, FIELD, GROUND_Y, M, PALETTE, PARTS, PART_ORDER, PX_TO_M } from './config.js';
import { MODE_BUILD, MODE_RESULT, MODE_TEST } from './world.js';
import { mulberry32 } from './random.js';

const PRESETS = [
  { id: 'tower40', label: '40M TOWER' },
  { id: 'skybridge', label: 'TWIN SKYBRIDGE' },
  { id: 'cascade', label: 'CASCADE YARD' },
];

const TOOL_DESC = {
  steel: 'holds 11% strain',
  timber: 'cheap · snaps first',
  glass: 'shatters on knock',
  cable: 'tension only',
  barrel: 'chain boom · 0.5 t',
  anchor: 'pins parts to pad',
};

function hexLerp(a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scale = 1;
    // Deterministic skyline + stars, dealt once from a fixed seed.
    const rng = mulberry32(7);
    this.stars = Array.from({ length: 90 }, () => ({
      x: rng() * FIELD.width, y: rng() * 260, r: rng() * 1.3 + 0.4, a: 0.25 + rng() * 0.55,
    }));
    this.far = this.skyline(rng, 46, 92, 60, 170, '#0e1930');
    this.near = this.skyline(rng, 64, 118, 110, 250, '#0a1424');
  }

  skyline(rng, wMin, wMax, hMin, hMax, color) {
    const out = [];
    let x = -20;
    while (x < FIELD.width + 40) {
      const w = wMin + rng() * (wMax - wMin);
      const h = hMin + rng() * (hMax - hMin);
      const wins = [];
      const cols = Math.max(2, Math.floor(w / 18));
      const rows = Math.max(3, Math.floor(h / 26));
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          if (rng() < 0.42) wins.push({ x: x + 5 + c * 18, y: GROUND_Y - h + 8 + r * 26 });
        }
      }
      out.push({ x, w, h, wins, color });
      x += w + 4 + rng() * 22;
    }
    return out;
  }

  resize(w, h, dpr) {
    const s = Math.min(w / FIELD.width, h / FIELD.height);
    this.scale = s * (dpr || 1);
    this.canvas.width = Math.round(FIELD.width * this.scale);
    this.canvas.height = Math.round(FIELD.height * this.scale);
  }

  render(world, ui) {
    const ctx = this.ctx;
    const W = FIELD.width; const H = FIELD.height;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.drawSky(ctx, world);
    const shake = world.engine.quake ? world.engine.quakeOffset() * 0.55 : 0;
    ctx.save();
    ctx.translate(shake, 0);
    this.drawGround(ctx);
    this.drawCrane(ctx, world);
    this.drawStructure(ctx, world);
    // Particles go down BEFORE the ball: a detonation flash must glow
    // AROUND the ball, never white it out — the 12 T ball stays readable.
    world.particles.draw(ctx);
    this.drawBall(ctx, world, ui);
    if (world.quakeActive) this.drawQuakeDust(ctx, world);
    ctx.restore();
    if (ui.drag && world.mode === MODE_BUILD) this.drawGhost(ctx, ui);
    if (!ui.hideHud) this.drawHud(ctx, world, ui);
  }

  /** Ghost preview of the part being dragged, with its length in metres. */
  drawGhost(ctx, ui) {
    const d = ui.drag;
    if (!d) return;
    const lenM = PX_TO_M(Math.hypot(d.x - d.sx, d.y - d.sy));
    ctx.save();
    ctx.strokeStyle = 'rgba(255,210,31,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(d.sx, d.sy); ctx.lineTo(d.x, d.y); ctx.stroke();
    ctx.setLineDash([]);
    const mx = (d.sx + d.x) / 2; const my = (d.sy + d.y) / 2;
    // The label sits BELOW the line, so it never collides with the tab row.
    ctx.fillStyle = 'rgba(8,14,26,0.9)';
    ctx.fillRect(mx - 34, my + 10, 68, 18);
    ctx.fillStyle = '#ffd27a';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`${lenM.toFixed(1)} m`, mx, my + 19);
    ctx.restore();
  }

  drawSky(ctx, world) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.55, PALETTE.skyMid);
    g.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FIELD.width, GROUND_Y + 2);
    for (const s of this.stars) {
      ctx.globalAlpha = s.a;
      ctx.fillStyle = '#cfe0ff';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    // Moon: a small cold disc in the gap between the preset tabs and the
    // action buttons, clear of both.
    ctx.fillStyle = '#e8f0ff';
    ctx.beginPath(); ctx.arc(948, 62, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.skyMid;
    ctx.beginPath(); ctx.arc(941, 57, 17, 0, Math.PI * 2); ctx.fill();
    for (const layer of [this.far, this.near]) {
      for (const b of layer) {
        ctx.fillStyle = b.color;
        ctx.fillRect(b.x, GROUND_Y - b.h, b.w, b.h);
        ctx.fillStyle = PALETTE.windowLit;
        for (const win of b.wins) ctx.fillRect(win.x, win.y, 7, 9);
      }
    }
    // Two floodlight cones from the pad, aimed at the structure — never at
    // empty middle sky. Narrow (±55 px at the top) and dim, so they frame
    // the tower instead of washing out the centre of the frame.
    const cones =
      world.preset === 'skybridge' ? [{ fx: 300, tx: 300 }, { fx: 950, tx: 950 }]
      : world.preset === 'cascade' ? [{ fx: 560, tx: 640 }, { fx: 900, tx: 760 }]
      : [{ fx: 452, tx: 640 }, { fx: 828, tx: 640 }];
    for (const { fx, tx } of cones) {
      const grad = ctx.createLinearGradient(fx, GROUND_Y, tx, 150);
      grad.addColorStop(0, 'rgba(255,243,196,0.13)');
      grad.addColorStop(1, 'rgba(255,243,196,0.01)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - 8, GROUND_Y); ctx.lineTo(fx + 8, GROUND_Y);
      ctx.lineTo(tx + 55, 150); ctx.lineTo(tx - 55, 150);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.arc(fx, GROUND_Y - 4, 5, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawGround(ctx) {
    ctx.fillStyle = PALETTE.ground;
    ctx.fillRect(0, GROUND_Y, FIELD.width, FIELD.height - GROUND_Y);
    ctx.fillStyle = PALETTE.groundEdge;
    ctx.fillRect(0, GROUND_Y, FIELD.width, 3);
    // Concrete foundation pad under the tower.
    ctx.fillStyle = PALETTE.pad;
    ctx.fillRect(400, 688, 500, 12);
    ctx.fillStyle = PALETTE.padEdge;
    ctx.fillRect(400, 688, 500, 2);
    // Hazard striping on the pad edge.
    for (let x = 408; x < 892; x += 28) {
      ctx.fillStyle = (Math.floor(x / 28) % 2 === 0) ? PALETTE.hazard : '#1c2635';
      ctx.beginPath();
      ctx.moveTo(x, 688); ctx.lineTo(x + 14, 688); ctx.lineTo(x + 8, 694); ctx.lineTo(x - 6, 694);
      ctx.closePath(); ctx.fill();
    }
    // Survey stakes + faint yard grid.
    ctx.strokeStyle = 'rgba(147,165,189,0.14)';
    ctx.lineWidth = 1;
    for (let x = 40; x < FIELD.width; x += 80) {
      ctx.beginPath(); ctx.moveTo(x, GROUND_Y + 12); ctx.lineTo(x, FIELD.height); ctx.stroke();
    }
  }

  drawCrane(ctx, world) {
    const { mastX, jibY } = CRANE;
    ctx.strokeStyle = PALETTE.crane;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(mastX, GROUND_Y); ctx.lineTo(mastX, jibY - 46); ctx.stroke();
    // Mast truss: diagonal lattice.
    ctx.strokeStyle = PALETTE.craneEdge;
    ctx.lineWidth = 2;
    for (let y = GROUND_Y - 30; y > jibY - 40; y -= 46) {
      ctx.beginPath(); ctx.moveTo(mastX - 14, y); ctx.lineTo(mastX + 14, y - 46); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mastX + 14, y); ctx.lineTo(mastX - 14, y - 46); ctx.stroke();
    }
    ctx.strokeStyle = PALETTE.craneLight;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(mastX - 5, GROUND_Y); ctx.lineTo(mastX - 5, jibY - 46); ctx.stroke();
    // Jib across the top, counter-jib to the right, apex + tie bars.
    ctx.strokeStyle = PALETTE.crane;
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(mastX - 16, jibY); ctx.lineTo(560, jibY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mastX, jibY); ctx.lineTo(mastX + 96, jibY); ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(mastX, jibY - 46); ctx.lineTo(mastX, jibY); ctx.stroke();
    ctx.strokeStyle = PALETTE.craneEdge;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(mastX, jibY - 46); ctx.lineTo(600, jibY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mastX, jibY - 46); ctx.lineTo(mastX + 92, jibY); ctx.stroke();
    // Counterweight block.
    ctx.fillStyle = '#2b3a4d';
    ctx.fillRect(mastX + 52, jibY - 22, 40, 26);
    // Cab.
    ctx.fillStyle = '#31435c';
    ctx.fillRect(mastX - 30, jibY + 2, 34, 22);
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillRect(mastX - 26, jibY + 6, 12, 10);
    // Trolley at the pivot.
    ctx.fillStyle = PALETTE.hazard;
    ctx.fillRect(CRANE.pivotX - 12, jibY - 6, 24, 12);
  }

  beamColor(beam) {
    const part = PARTS[beam.material] || PARTS.steel;
    const limit = part.breakStrain;
    const r = Math.min(1, beam.strain / limit);
    if (r < 0.30) return part.color;
    if (r < 0.55) return hexLerp(part.color, '#ffd23d', (r - 0.30) / 0.25);
    if (r < 0.80) return hexLerp('#ffd23d', '#ff8a2a', (r - 0.55) / 0.25);
    return hexLerp('#ff8a2a', '#ff3d1e', (r - 0.80) / 0.20);
  }

  drawStructure(ctx, world) {
    const eng = world.engine;
    // Cables first (behind beams), then beams, then barrels.
    for (const cable of eng.cables) {
      if (cable.broken) continue;
      const a = eng.points[cable.a]; const b = eng.points[cable.b];
      ctx.strokeStyle = '#dfe7ee';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // Solid floor slabs under every horizontal beam: a frame tower reads
    // as a building because each floor is a plate, not just a line. Drawn
    // from live endpoints, so a slab rides down with its floor as the
    // tower collapses. The skybridge deck gets its floor the same way.
    for (const beam of eng.beams) {
      if (beam.broken) continue;
      const a = eng.points[beam.a]; const b = eng.points[beam.b];
      if (Math.abs(a.y - b.y) > 8 || Math.abs(a.x - b.x) < 20) continue;
      const x = Math.min(a.x, b.x); const w = Math.abs(a.x - b.x);
      const y = (a.y + b.y) / 2;
      ctx.fillStyle = 'rgba(30,40,56,0.92)';
      ctx.fillRect(x, y - 6, w, 12);
      ctx.fillStyle = 'rgba(120,140,165,0.55)';
      ctx.fillRect(x, y - 6, w, 2);
    }
    // The skybridge deck sags under the ball, so its beams are no longer
    // flat — thicken them along their live angle, or the bridge reads as
    // a few thin lines instead of a walkway.
    if (world.preset === 'skybridge') {
      ctx.save();
      ctx.strokeStyle = 'rgba(30,40,56,0.92)';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      for (const beam of eng.beams) {
        if (beam.broken) continue;
        const a = eng.points[beam.a]; const b = eng.points[beam.b];
        const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
        if (mx < 350 || mx > 900 || my < 380 || my > 520) continue;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.restore();
    }
    for (const beam of eng.beams) {
      if (beam.broken) continue;
      const a = eng.points[beam.a]; const b = eng.points[beam.b];
      const part = PARTS[beam.material] || PARTS.steel;
      const col = this.beamColor(beam);
      ctx.lineCap = 'round';
      if (beam.material === 'glass') {
        ctx.strokeStyle = 'rgba(127,224,242,0.45)';
        ctx.lineWidth = part.width + 3;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.strokeStyle = PALETTE.glassEdge;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        continue;
      }
      ctx.strokeStyle = part.dark;
      ctx.lineWidth = part.width + 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = part.width;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      // Metallic rim light along the top edge.
      ctx.strokeStyle = 'rgba(223,233,242,0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(a.x, a.y - part.width / 2 + 1); ctx.lineTo(b.x, b.y - part.width / 2 + 1); ctx.stroke();
      // Joint rivets.
      ctx.fillStyle = '#dfe9f2';
      ctx.beginPath(); ctx.arc(a.x, a.y, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(b.x, b.y, 2, 0, Math.PI * 2); ctx.fill();
    }
    // Anchor bolts: yellow plates where the structure meets the pad.
    for (const p of eng.points) {
      if (!p.ground) continue;
      ctx.fillStyle = PALETTE.hazard;
      ctx.fillRect(p.x - 5, p.y - 6, 10, 6);
      ctx.fillStyle = '#1c2635';
      ctx.fillRect(p.x - 2, p.y - 4, 4, 3);
    }
    // TNT barrels: industrial cylinders, not candy — dark charcoal body,
    // red bands top and bottom, a stencilled TNT label, a fuse cord that
    // sparks while lit. Drawn upright, centred on the barrel's point.
    for (const barrel of eng.barrels) {
      if (barrel.gone) continue;
      const p = eng.points[barrel.p];
      const r = barrel.r;
      ctx.save();
      ctx.translate(p.x, p.y);
      // Body.
      ctx.fillStyle = '#23272e';
      ctx.strokeStyle = '#0f1216';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-r, -r - 3, r * 2, r * 2 + 6, 5);
      ctx.fill(); ctx.stroke();
      // Red bands, top and bottom.
      ctx.fillStyle = PALETTE.barrel;
      ctx.fillRect(-r, -r - 3, r * 2, 6);
      ctx.fillRect(-r, r - 3, r * 2, 6);
      // Stencilled label.
      ctx.fillStyle = '#f2f5f8';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('TNT', 0, 1);
      // Fuse cord up from the top, sparking while lit.
      ctx.strokeStyle = '#8b98a5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -r - 3);
      ctx.quadraticCurveTo(6, -r - 12, 12, -r - 10);
      ctx.stroke();
      if (barrel.fuse !== null) {
        ctx.fillStyle = '#ffd97a';
        ctx.beginPath(); ctx.arc(12, -r - 10, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(12, -r - 10, 1.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    // Height survey marker for the 40 m tower: a dimension line beside the
    // tower with a 40 M chip, so the scale in the title is visible in the
    // frame. Static (a survey marker), drawn for the tower preset only.
    if (world.preset === 'tower40') {
      const mx = 474; const topY = 140;
      ctx.save();
      ctx.strokeStyle = 'rgba(147,165,189,0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(mx, topY); ctx.lineTo(mx, GROUND_Y); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx - 8, topY); ctx.lineTo(mx + 8, topY);
      ctx.moveTo(mx - 8, GROUND_Y); ctx.lineTo(mx + 8, GROUND_Y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(8,14,26,0.92)';
      ctx.strokeStyle = 'rgba(255,210,122,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(mx - 26, 408, 52, 22, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd27a';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('40 M', mx, 419);
      ctx.restore();
    }
  }

  drawBall(ctx, world, ui) {
    const eng = world.engine;
    if (eng.ball < 0) return;
    const bp = eng.points[eng.ball];
    // Predicted swing arc while the ball is still parked: dashed, from the
    // parked position along the pendulum circle to straight down, then a
    // dashed line on into the tower's middle.
    if (eng.parked && !ui.hideHud) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,210,31,0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 7]);
      ctx.beginPath();
      // Canvas arc angles are measured from +x; the swing angle is measured
      // from straight down, so parked angle a sits at PI/2 - a on the circle.
      ctx.arc(CRANE.pivotX, CRANE.pivotY, CRANE.cableLength,
        Math.PI / 2 - CRANE.parkAngle, Math.PI / 2, CRANE.parkAngle < 0);
      ctx.stroke();
      ctx.setLineDash([4, 6]);
      // Impact marker: a small amber crosshair on the tower's middle.
      ctx.beginPath();
      ctx.moveTo(628, 420); ctx.lineTo(652, 420);
      ctx.moveTo(640, 408); ctx.lineTo(640, 432);
      ctx.stroke();
      ctx.restore();
    }
    // Swing trail: the last second of the ball, fading — a curved light
    // arc that shows where the 12 T ball came from.
    if (world.trail.length > 1 && !eng.parked) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i < world.trail.length; i++) {
        const k = i / world.trail.length;
        ctx.strokeStyle = `rgba(255,210,31,${(0.8 * k).toFixed(3)})`;
        ctx.lineWidth = 3 + 4 * k;
        ctx.beginPath();
        ctx.moveTo(world.trail[i - 1].x, world.trail[i - 1].y);
        ctx.lineTo(world.trail[i].x, world.trail[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }
    // The pendulum cable.
    ctx.strokeStyle = '#c8d4de';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(CRANE.pivotX, CRANE.pivotY); ctx.lineTo(bp.x, bp.y); ctx.stroke();
    // The 12 T ball: dark steel, hazard chevron band, big label.
    ctx.save();
    ctx.translate(bp.x, bp.y);
    const grad = ctx.createRadialGradient(-10, -12, 4, 0, 0, CRANE.ballRadius + 4);
    grad.addColorStop(0, '#4a5c70');
    grad.addColorStop(0.6, '#2b3646');
    grad.addColorStop(1, '#161e29');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, CRANE.ballRadius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7d94ad';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, CRANE.ballRadius - 1, 0, Math.PI * 2); ctx.stroke();
    // Hazard band.
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, CRANE.ballRadius - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = PALETTE.hazard;
    for (let x = -CRANE.ballRadius; x < CRANE.ballRadius; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, -6); ctx.lineTo(x + 8, -6); ctx.lineTo(x + 2, 6); ctx.lineTo(x - 6, 6);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('12 T', 0, -14);
    ctx.restore();
  }

  drawQuakeDust(ctx, world) {
    // Seismic dust jets out of the foundations while the ground moves —
    // tall, dense and unmistakable, with a ground-hugging dust band along
    // the whole pad.
    const trace = world.quakeTrace;
    const amp = trace.length ? Math.abs(trace[trace.length - 1]) : 0;
    ctx.save();
    const bandA = Math.min(0.4, 0.12 + amp / 60);
    const band = ctx.createLinearGradient(0, GROUND_Y - 26, 0, GROUND_Y);
    band.addColorStop(0, 'rgba(160,180,205,0)');
    band.addColorStop(1, `rgba(160,180,205,${bandA.toFixed(3)})`);
    ctx.fillStyle = band;
    ctx.fillRect(180, GROUND_Y - 26, 920, 26);
    for (let i = 0; i < 16; i++) {
      const bx = 220 + i * 56;
      const h = 16 + amp * (1.1 + (i % 3) * 0.7);
      ctx.fillStyle = `rgba(160,180,205,${Math.min(0.42, 0.12 + amp / 55).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(bx, GROUND_Y - h / 2, 18 + amp * 0.5, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- HUD ----

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = PALETTE.hudBar;
    ctx.strokeStyle = PALETTE.hudLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill(); ctx.stroke();
  }

  drawHud(ctx, world, ui) {
    // Title, top-left.
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.fillText('WRECKWRIGHT: SITE 7', 16, 32);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('40m TOWER vs 12T BALL & M6.2 QUAKE', 16, 50);
    ctx.fillStyle = PALETTE.amber;
    ctx.font = 'bold 11px system-ui, sans-serif';
    const modeLabel = world.mode === MODE_TEST ? '● TEST RUNNING'
      : world.mode === MODE_RESULT ? '■ RESULT' : '○ BUILD — FREE SANDBOX';
    ctx.fillText(modeLabel, 16, 68);

    // Preset tabs, top-centre.
    PRESETS.forEach((p, i) => {
      const x = 415 + i * 152; const y = 14; const w = 144; const h = 34;
      const active = world.preset === p.id;
      ctx.fillStyle = active ? 'rgba(255,210,122,0.92)' : 'rgba(8,14,26,0.88)';
      ctx.strokeStyle = active ? '#ffd27a' : 'rgba(147,165,189,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = active ? '#101827' : PALETTE.text;
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.label, x + w / 2, y + h / 2 + 1);
    });

    // Action buttons, top-right — far from the tabs, never overlapping.
    const bx = 1030; const bw = 234;
    this.actionButton(ctx, bx, 14, bw, 38, 'RELEASE 12T  [SPACE]', world.mode !== MODE_TEST);
    this.actionButton(ctx, bx, 58, bw, 38, 'M6.2 QUAKE  [Q]', true, world.quakeActive);

    // Meters panel, right side under the buttons.
    const mx = 1030; const my = 108; const mw = 234; const mh = 132;
    this.panel(ctx, mx, my, mw, mh);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillText('COLLAPSE', mx + 12, my + 20);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`${world.collapsePct}%`, mx + 12, my + 44);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`TONNES WRECKED  ${world.tonnesWrecked.toFixed(1)} t`, mx + 12, my + 64);
    ctx.fillText(`BALL  ${world.ballSpeedMs.toFixed(1)} m/s`, mx + 12, my + 82);
    ctx.fillText(`STANDING  ${world.standingPct}%  ·  PARTS ${world.totalParts}`, mx + 12, my + 100);
    // Seismograph strip.
    ctx.fillStyle = '#0a1424';
    ctx.fillRect(mx + 12, my + 108, mw - 24, 14);
    ctx.strokeStyle = world.quakeActive ? '#ff5d47' : 'rgba(127,224,242,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const trace = world.quakeTrace;
    for (let i = 0; i < trace.length; i++) {
      const x = mx + 12 + (i / 120) * (mw - 24);
      const y = my + 115 - trace[i] * 0.45;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = world.quakeActive ? '#ff5d47' : PALETTE.muted;
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(world.quakeActive ? 'M6.2 QUAKE' : 'SEISMOGRAPH', mx + mw - 12, my + 20);

    // Slow-mo + quake badges, left of the meters panel when live.
    if (world.slowmo && world.mode === MODE_TEST) {
      ctx.fillStyle = 'rgba(127,224,242,0.9)';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('SLOW-MO 0.2x', 1014, 130);
    }

    // Controls hint, one line, bottom-left above the tool cards — on its
    // own solid pill, so the ground line and pad striping behind it can
    // never eat the letters. The pill is drawn in HUD order, last.
    const hint = 'DRAG ball to fling  ·  RIGHT-CLICK cuts cable  ·  SHIFT slow-mo  ·  Q quake  ·  R reset';
    ctx.font = '11px system-ui, sans-serif';
    const hintW = ctx.measureText(hint).width;
    ctx.fillStyle = 'rgba(8,14,26,0.92)';
    ctx.strokeStyle = 'rgba(147,165,189,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(12, 682, hintW + 20, 24, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'left';
    ctx.fillText(hint, 22, 698);

    // Six tool cards, bottom row, roomy — no text ever overflows.
    const cw = 152; const gap = 8; const total = 6 * cw + 5 * gap;
    const x0 = Math.round((FIELD.width - total) / 2);
    PART_ORDER.forEach((id, i) => {
      const part = PARTS[id];
      const x = x0 + i * (cw + gap); const y = 716; const h = 64;
      const selected = ui.selected === id;
      ctx.fillStyle = selected ? 'rgba(255,210,122,0.16)' : PALETTE.hudBar;
      ctx.strokeStyle = selected ? '#ffd27a' : 'rgba(147,165,189,0.45)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.beginPath(); ctx.roundRect(x, y, cw, h, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = selected ? PALETTE.amber : PALETTE.muted;
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`[${part.key}]`, x + 10, y + 16);
      ctx.fillStyle = PALETTE.text;
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(part.name, x + 10, y + 34);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillText(TOOL_DESC[id], x + 10, y + 50);
      // Colour chip.
      ctx.fillStyle = part.color;
      ctx.fillRect(x + cw - 22, y + 8, 12, 12);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.strokeRect(x + cw - 22, y + 8, 12, 12);
    });

    // Result banner, centre.
    if (world.mode === MODE_RESULT && world.result) {
      const r = world.result;
      const w = 460; const h = 96; const x = (FIELD.width - w) / 2; const y = 250;
      this.panel(ctx, x, y, w, h);
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.amber;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText('TEST COMPLETE', x + w / 2, y + 28);
      ctx.fillStyle = PALETTE.text;
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillText(`COLLAPSE ${r.collapse}%  ·  ${r.tonnes.toFixed(1)} t WRECKED`, x + w / 2, y + 60);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('SPACE — build again   ·   R — reset yard', x + w / 2, y + 82);
    }
  }

  actionButton(ctx, x, y, w, h, label, enabled, active = false) {
    ctx.fillStyle = active ? '#ff5d47' : enabled ? 'rgba(255,210,31,0.92)' : 'rgba(8,14,26,0.88)';
    ctx.strokeStyle = active ? '#ff8a7a' : '#ffd21f';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = active ? '#fff' : enabled ? '#101827' : PALETTE.muted;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }
}

export { M, PX_TO_M };
