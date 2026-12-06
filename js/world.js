'use strict';
// ─────────────────────────────────────────────────────────────
//  World: grid, physics helpers, walls (arms), enemies, boss,
//  gifts, coins, particles.
// ─────────────────────────────────────────────────────────────

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function pickWeighted(obj) {
  const entries = Array.isArray(obj) ? obj.map(o => [o, o.w]) : Object.entries(obj);
  let tot = 0; for (const [, w] of entries) tot += w;
  let r = Math.random() * tot;
  for (const [k, w] of entries) { if ((r -= w) <= 0) return k; }
  return entries[0][0];
}
function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }

// ── Grid ────────────────────────────────────────────────────
class Grid {
  constructor() { this.c = new Uint8Array(COLS * ROWS); this.reset(); }
  reset() {
    this.c.fill(0);
    for (let x = 0; x < COLS; x++) { this.c[x] = 1; this.c[(ROWS - 1) * COLS + x] = 1; }
    for (let y = 0; y < ROWS; y++) { this.c[y * COLS] = 1; this.c[y * COLS + COLS - 1] = 1; }
    this.filled = 0;
  }
  get(x, y) { return (x < 0 || y < 0 || x >= COLS || y >= ROWS) ? 1 : this.c[y * COLS + x]; }
  fill(x, y) {
    const i = y * COLS + x;
    if (this.c[i]) return false;
    this.c[i] = 1; this.filled++; return true;
  }
  frac() { return this.filled / INTERIOR; }

  // Label every empty region. Returns { label:Int32Array, sizes:[] , cells:[[idx...]] }
  regions() {
    const label = new Int32Array(COLS * ROWS).fill(-1);
    const sizes = [], cells = [];
    const stack = [];
    for (let i = 0; i < COLS * ROWS; i++) {
      if (this.c[i] || label[i] >= 0) continue;
      const id = sizes.length, list = [];
      label[i] = id; stack.push(i);
      while (stack.length) {
        const j = stack.pop(); list.push(j);
        const x = j % COLS, y = (j / COLS) | 0;
        if (x > 0 && !this.c[j - 1] && label[j - 1] < 0) { label[j - 1] = id; stack.push(j - 1); }
        if (x < COLS - 1 && !this.c[j + 1] && label[j + 1] < 0) { label[j + 1] = id; stack.push(j + 1); }
        if (y > 0 && !this.c[j - COLS] && label[j - COLS] < 0) { label[j - COLS] = id; stack.push(j - COLS); }
        if (y < ROWS - 1 && !this.c[j + COLS] && label[j + COLS] < 0) { label[j + COLS] = id; stack.push(j + COLS); }
      }
      sizes.push(list.length); cells.push(list);
    }
    return { label, sizes, cells };
  }

  // Region id of an entity (checks cells its body overlaps)
  regionOf(e, label) {
    const cx = Math.floor(e.x / CELL), cy = Math.floor(e.y / CELL);
    let l = label[cy * COLS + cx];
    if (l >= 0) return l;
    const pts = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (const [sx, sy] of pts) {
      const x = Math.floor((e.x + sx * e.r * 0.9) / CELL), y = Math.floor((e.y + sy * e.r * 0.9) / CELL);
      if (x >= 0 && y >= 0 && x < COLS && y < ROWS) { l = label[y * COLS + x]; if (l >= 0) return l; }
    }
    return -1;
  }
}

function circleHitsSolid(x, y, r, grid) {
  const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r - 0.001) / CELL);
  const y0 = Math.floor((y - r) / CELL), y1 = Math.floor((y + r - 0.001) / CELL);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    if (!grid.get(cx, cy)) continue;
    const nx = clamp(x, cx * CELL, cx * CELL + CELL), ny = clamp(y, cy * CELL, cy * CELL + CELL);
    const dx = x - nx, dy = y - ny;
    if (dx * dx + dy * dy < r * r) return true;
  }
  return false;
}

function circleRect(x, y, r, rx0, ry0, rx1, ry1) {
  const nx = clamp(x, rx0, rx1), ny = clamp(y, ry0, ry1);
  const dx = x - nx, dy = y - ny;
  return dx * dx + dy * dy < r * r;
}

// Move a circular body through the tile grid, reflecting off solid cells.
function moveBody(e, dt, grid) {
  const sp = Math.max(Math.abs(e.vx), Math.abs(e.vy)) * dt;
  const steps = Math.max(1, Math.ceil(sp / (Math.min(e.r, CELL / 2) * 0.5)));
  const sdt = dt / steps; let hit = false;
  for (let i = 0; i < steps; i++) {
    e.x += e.vx * sdt;
    if (circleHitsSolid(e.x, e.y, e.r, grid)) { e.x -= e.vx * sdt; e.vx = -e.vx; hit = true; }
    e.y += e.vy * sdt;
    if (circleHitsSolid(e.x, e.y, e.r, grid)) { e.y -= e.vy * sdt; e.vy = -e.vy; hit = true; }
  }
  return hit;
}

// If a body somehow ends up inside a wall, pop it to the nearest open cell.
function unstick(e, grid) {
  if (!circleHitsSolid(e.x, e.y, e.r, grid)) return;
  const cx = Math.floor(e.x / CELL), cy = Math.floor(e.y / CELL);
  for (let rad = 0; rad < 20; rad++) {
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
      const px = (cx + dx + 0.5) * CELL, py = (cy + dy + 0.5) * CELL;
      if (!circleHitsSolid(px, py, e.r, grid)) { e.x = px; e.y = py; return; }
    }
  }
}

function randomDiagonal(speed) {
  const a = rand(0.35, 1.22) + Math.floor(Math.random() * 4) * Math.PI / 2;
  return [Math.cos(a) * speed, Math.sin(a) * speed];
}

// ── Walls ───────────────────────────────────────────────────
// A wall launch creates two arms that grow in opposite directions from
// the origin cell. Each arm becomes solid independently when it reaches
// an obstacle — exactly like the classic, but each arm can be broken alone.
class Arm {
  constructor(ox, oy, dx, dy) {
    this.ox = ox; this.oy = oy; this.dx = dx; this.dy = dy;
    this.prog = 0.5; this.covered = 1; this.complete = false; this.dead = false;
  }
  extent() { return Math.min(this.prog, this.covered - 0.5) * CELL; }
  rect() {
    const cx = (this.ox + 0.5) * CELL, cy = (this.oy + 0.5) * CELL, e = this.extent(), h = CELL / 2;
    if (this.dx) {
      const x2 = cx + this.dx * e;
      return [Math.min(cx, x2), cy - h, Math.max(cx, x2), cy + h];
    }
    const y2 = cy + this.dy * e;
    return [cx - h, Math.min(cy, y2), cx + h, Math.max(cy, y2)];
  }
  tip() {
    const e = this.extent();
    return [(this.ox + 0.5) * CELL + this.dx * e, (this.oy + 0.5) * CELL + this.dy * e];
  }
  grow(dt, speed, grid) {
    this.prog += speed * dt / CELL;
    while (this.prog > this.covered - 0.5) {
      const nx = this.ox + this.dx * this.covered, ny = this.oy + this.dy * this.covered;
      if (grid.get(nx, ny)) { this.prog = this.covered - 0.5; this.complete = true; break; }
      this.covered++;
    }
  }
  cells() {
    const out = [];
    for (let i = 0; i < this.covered; i++) out.push([this.ox + this.dx * i, this.oy + this.dy * i]);
    return out;
  }
}

// ── Enemies ─────────────────────────────────────────────────
class Enemy {
  constructor(type, x, y, speedMul = 1) {
    const d = ENEMY[type];
    this.type = type; this.x = x; this.y = y; this.r = d.r;
    this.baseSpeed = d.speed * speedMul;
    [this.vx, this.vy] = randomDiagonal(this.baseSpeed);
    this.dead = false; this.t = Math.random() * 10; this.burst = 0;
    this.fuse = -1; this.isolated = false; this.spawnT = 0.6;
    this.trail = [];
    this.nextJitter = rand(0.3, 0.9);
  }
  get hostile() { return true; }
  speed() { return Math.hypot(this.vx, this.vy); }
  setSpeed(s) { const c = this.speed() || 1; this.vx *= s / c; this.vy *= s / c; }

  update(dt, g) {
    this.t += dt;
    if (this.spawnT > 0) this.spawnT -= dt;
    let slow = g.stasis > 0 ? TUNE.stasisSlow : 1;
    let target = this.baseSpeed * (this.burst > 0 ? 1.9 : 1);
    if (this.burst > 0) this.burst -= dt;

    if (this.type === 'volatile') {
      this.nextJitter -= dt;
      if (this.nextJitter <= 0) {
        this.nextJitter = rand(0.25, 0.8);
        const a = Math.atan2(this.vy, this.vx) + rand(-0.8, 0.8);
        const s = this.baseSpeed * rand(0.75, 1.3);
        this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s;
      }
      target = this.speed();
      if (this.fuse >= 0) {
        const before = this.fuse;
        this.fuse -= dt;
        if (Math.floor(before * 8) !== Math.floor(this.fuse * 8)) Sound.play('fuse');
        if (this.fuse <= 0) { g.detonate(this); return; }
      }
    }
    if (this.type === 'seeker') {
      let tx, ty;
      const tip = g.nearestTip(this.x, this.y);
      if (tip) { [tx, ty] = tip; } else { tx = (g.cursor.cx + 0.5) * CELL; ty = (g.cursor.cy + 0.5) * CELL; }
      const want = Math.atan2(ty - this.y, tx - this.x);
      let cur = Math.atan2(this.vy, this.vx);
      let diff = ((want - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      cur += clamp(diff, -TUNE.seekerTurn * dt, TUNE.seekerTurn * dt);
      const s = this.baseSpeed * (tip ? 1.15 : 1);
      this.vx = Math.cos(cur) * s; this.vy = Math.sin(cur) * s;
      target = s;
    }
    if (this.type !== 'volatile' && this.type !== 'seeker') {
      // ease back to cruising speed after a burst
      const s = this.speed(); this.setSpeed(lerp(s, target, Math.min(1, dt * 3)));
    }
    const ovx = this.vx, ovy = this.vy;
    this.vx *= slow; this.vy *= slow;
    const bounced = moveBody(this, dt, g.grid);
    this.vx /= slow; this.vy /= slow;
    // moveBody may flip signs; preserve flipped direction with original magnitude
    if (Math.sign(this.vx) !== Math.sign(ovx)) this.vx = -ovx; else this.vx = ovx;
    if (Math.sign(this.vy) !== Math.sign(ovy)) this.vy = -ovy; else this.vy = ovy;
    if (bounced && g.state === 'play') Sound.play('bounce', this.type === 'volatile' ? 900 : 520);

    this.trail.push([this.x, this.y]); if (this.trail.length > 8) this.trail.shift();
  }

  // Skitter reaction when a wall is launched near it
  startle() {
    const a = Math.random() * Math.PI * 2;
    const s = this.speed();
    this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s;
    // avoid near-axis headings that make it feel buggy
    if (Math.abs(this.vx) < s * 0.25) this.vx = Math.sign(this.vx || 1) * s * 0.3;
    if (Math.abs(this.vy) < s * 0.25) this.vy = Math.sign(this.vy || 1) * s * 0.3;
    this.burst = 0.7;
  }
}

// ── Boss ────────────────────────────────────────────────────
class Warden {
  constructor(x, y, speedMul = 1) {
    const d = ENEMY.warden;
    this.type = 'warden'; this.x = x; this.y = y; this.r = d.r;
    this.baseSpeed = d.speed * speedMul;
    [this.vx, this.vy] = randomDiagonal(this.baseSpeed);
    this.dead = false; this.t = 0; this.phase = 1;
    this.sparkT = 4; this.hatchT = 7; this.tele = 0; this.hurt = 0;
    this.startArea = 1; this.area = 1; this.killArea = 90;
    this.dying = -1; this.spawnT = 1;
  }
  get hp() { return clamp((this.area - this.killArea) / (this.startArea - this.killArea), 0, 1); }
  update(dt, g) {
    this.t += dt; this.hurt = Math.max(0, this.hurt - dt);
    if (this.spawnT > 0) this.spawnT -= dt;
    if (this.dying >= 0) {
      this.dying += dt;
      if (Math.random() < dt * 14) g.burst(this.x + rand(-24, 24), this.y + rand(-24, 24), ENEMY.warden.color, 10, 160);
      if (Math.random() < dt * 5) Sound.play('explode');
      g.shake = Math.max(g.shake, 6);
      if (this.dying > 2.2) g.bossDefeated(this);
      return;
    }
    const slow = g.stasis > 0 ? TUNE.stasisSlow : 1;
    const spd = this.baseSpeed * (1 + (this.phase - 1) * 0.35);
    const c = Math.hypot(this.vx, this.vy) || 1; this.vx *= spd / c; this.vy *= spd / c;
    this.vx *= slow; this.vy *= slow;
    moveBody(this, dt, g.grid);
    this.vx /= slow; this.vy /= slow;

    const rate = slow < 1 ? 0.25 : 1;
    // spark ring attack with telegraph
    this.sparkT -= dt * rate;
    if (this.sparkT <= 0 && this.tele <= 0) { this.tele = 0.9; Sound.play('hatch'); }
    if (this.tele > 0) {
      this.tele -= dt * rate;
      if (this.tele <= 0) {
        const n = [0, 6, 8, 12][this.phase];
        const off = Math.random() * Math.PI;
        for (let i = 0; i < n; i++) {
          const a = off + i / n * Math.PI * 2;
          g.sparks.push({ x: this.x + Math.cos(a) * this.r, y: this.y + Math.sin(a) * this.r, vx: Math.cos(a) * 165, vy: Math.sin(a) * 165, r: 4, life: 5 });
        }
        Sound.play('spark');
        this.sparkT = [0, 5.5, 4.6, 3.6][this.phase];
      }
    }
    // hatch minions
    this.hatchT -= dt * rate;
    if (this.hatchT <= 0) {
      this.hatchT = [0, 9, 7, 5.5][this.phase];
      const minions = g.enemies.filter(e => !e.dead).length;
      if (minions < 3 + this.phase) {
        const type = this.phase >= 3 && Math.random() < 0.5 ? 'skitter' : this.phase >= 2 && Math.random() < 0.3 ? 'seeker' : 'drifter';
        g.spawnEnemy(type, this.x, this.y, true);
        Sound.play('hatch');
      }
    }
  }
  setArea(a, g) {
    if (a < this.area) this.hurt = 0.4;
    this.area = a;
    const hp = this.hp;
    const newPhase = hp <= 0.3 ? 3 : hp <= 0.62 ? 2 : 1;
    if (newPhase > this.phase) {
      this.phase = newPhase;
      Sound.play('roar'); g.shake = 14;
      g.floatText(this.x, this.y - 34, this.phase === 2 ? 'THE WARDEN STIRS' : 'THE WARDEN RAGES', '#ff7ac0', 1.6);
      for (let i = 0; i < 2; i++) g.spawnEnemy('drifter', this.x, this.y, true);
      this.sparkT = 0.5;
    }
    if (a <= this.killArea && this.dying < 0) { this.dying = 0; Sound.play('roar'); g.floatText(this.x, this.y - 34, 'CRUSHED!', '#fff', 2); }
  }
}

// ── Pickups ─────────────────────────────────────────────────
class Pickup {
  constructor(kind, value, x, y) {
    this.kind = kind; this.value = value; this.x = x; this.y = y; this.r = 7;
    [this.vx, this.vy] = randomDiagonal(48);
    this.life = kind === 'coin' ? TUNE.coinLife : TUNE.giftLife; this.t = 0; this.dead = false;
  }
  update(dt, g) {
    this.t += dt; this.life -= dt;
    if (this.life <= 0) { this.dead = true; g.burst(this.x, this.y, '#556', 6, 60); return; }
    moveBody(this, dt, g.grid);
  }
  color() { return this.kind === 'coin' ? (this.value < 1 ? '#ff4d5e' : '#ffd84a') : GIFTS[this.value].color; }
}
