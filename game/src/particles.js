// Destruction VFX: sharp additive particles only — no radial orange blobs,
// no plain shockwave rings. Glass flies as cyan-white triangles, steel throws
// velocity-streaked sparks, a barrel goes off as a brief white-yellow core
// flash, and the dust that follows is dark grey smoke. Deterministic: every
// burst is dealt from the world's seeded RNG.
import { mulberry32 } from './random.js';

export class Particles {
  constructor(seed = 20261129) {
    this.rng = mulberry32(seed ^ 0x9e3779b9);
    this.list = []; // {kind,x,y,vx,vy,life,max,size,rot,vr,shade}
    this.flashes = []; // {x,y,life,max,r}
  }

  get count() { return this.list.length; }

  burstGlass(x, y, n = 14) {
    for (let i = 0; i < n; i++) this.spawn('glass', x, y, 320, 0.55, 3 + this.rng() * 7);
  }

  burstSparks(x, y, n = 16) {
    for (let i = 0; i < n; i++) this.spawn('spark', x, y, 520, 0.4, 2 + this.rng() * 4);
  }

  burstDebris(x, y, n = 8) {
    for (let i = 0; i < n; i++) this.spawn('debris', x, y, 260, 0.9, 3 + this.rng() * 5);
  }

  burstSmoke(x, y, n = 6) {
    for (let i = 0; i < n; i++) this.spawn('smoke', x, y, 70, 1.6, 10 + this.rng() * 14);
  }

  /** The one bright thing allowed at a detonation: a tight white-yellow
   * core with sharp spikes — small and hard, never a big white blob. */
  flash(x, y, r = 48) {
    this.flashes.push({ x, y, life: 0.38, max: 0.38, r });
    this.burstSparks(x, y, 34);
    this.burstGlass(x, y, 12);
    this.burstSmoke(x, y, 10);
  }

  /** Red-white cutting sparks: the cable cutter leaves a visible wound. */
  burstCut(x, y) {
    for (let i = 0; i < 18; i++) {
      const p = this.spawn('cut', x, y, 420, 0.35, 2 + this.rng() * 3);
      p.shade = i % 2 === 0 ? '#ff5d47' : '#ffffff';
    }
  }

  spawn(kind, x, y, speed, life, size) {
    const a = this.rng() * Math.PI * 2;
    const v = speed * (0.35 + this.rng() * 0.65);
    const p = {
      kind, x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.25,
      life: life * (0.6 + this.rng() * 0.7), max: life,
      size, rot: this.rng() * Math.PI * 2, vr: (this.rng() - 0.5) * 14,
      shade: kind === 'glass' ? (this.rng() < 0.5 ? '#c8f2fc' : '#7fe0f2')
        : kind === 'spark' ? '#ffd97a'
        : kind === 'debris' ? '#8fa3b8' : '#ffffff',
    };
    this.list.push(p);
    return p;
  }

  step(dt) {
    const g = kind => (kind === 'smoke' ? -26 : kind === 'glass' ? 420 : 640);
    for (const p of this.list) {
      p.life -= dt;
      p.vy += g(p.kind) * dt;
      p.vx *= 0.995; p.vy *= 0.995;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.y > 700 && p.kind !== 'smoke') { p.y = 700; p.vy *= -0.35; p.vx *= 0.7; }
    }
    this.list = this.list.filter(p => p.life > 0);
    for (const f of this.flashes) f.life -= dt;
    this.flashes = this.flashes.filter(f => f.life > 0);
    if (this.list.length > 900) this.list.splice(0, this.list.length - 900);
  }

  /** Draw after the structure, before the HUD. */
  draw(ctx) {
    // Smoke first, normal blend, dark — it sits BEHIND the bright stuff.
    for (const p of this.list) {
      if (p.kind !== 'smoke') continue;
      const a = Math.max(0, p.life / p.max) * 0.32;
      ctx.fillStyle = `rgba(38,44,54,${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.25 - p.life / p.max * 0.25), 0, Math.PI * 2); ctx.fill();
    }
    // Flashes: a tight core with four sharp spikes, fast falloff — the
    // glow hugs the detonation instead of whitewashing the frame.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flashes) {
      const k = Math.max(0, f.life / f.max);
      const R = f.r * (1.1 - k * 0.1);
      const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, R);
      grad.addColorStop(0, `rgba(255,255,240,${(0.95 * k).toFixed(3)})`);
      grad.addColorStop(0.25, `rgba(255,214,120,${(0.85 * k).toFixed(3)})`);
      grad.addColorStop(0.6, `rgba(255,140,40,${(0.35 * k).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, Math.PI * 2); ctx.fill();
      // Hard white core + four spikes.
      ctx.globalAlpha = k;
      ctx.fillStyle = '#fffdf2';
      ctx.beginPath(); ctx.arc(f.x, f.y, Math.max(2, f.r * 0.2 * k), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffe9a8';
      ctx.lineWidth = 2;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.beginPath();
        ctx.moveTo(f.x + dx * f.r * 0.25, f.y + dy * f.r * 0.25);
        ctx.lineTo(f.x + dx * f.r * (0.6 + 0.5 * k), f.y + dy * f.r * (0.6 + 0.5 * k));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    for (const p of this.list) {
      const a = Math.max(0, p.life / p.max);
      if (p.kind === 'glass') {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.shade;
        ctx.beginPath();
        ctx.moveTo(-p.size, p.size * 0.6); ctx.lineTo(p.size, 0); ctx.lineTo(-p.size * 0.4, -p.size);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      } else if (p.kind === 'spark' || p.kind === 'cut') {
        ctx.globalAlpha = a;
        ctx.strokeStyle = p.shade;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else if (p.kind === 'debris') {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = a * 0.9;
        ctx.fillStyle = p.shade;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
