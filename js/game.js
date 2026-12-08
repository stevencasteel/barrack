'use strict';
// ─────────────────────────────────────────────────────────────
//  Game: state machine, rules, input, HUD and main loop.
// ─────────────────────────────────────────────────────────────

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let viewScale = 1;

function resize() {
  const s = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H);
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = Math.floor(VIEW_W * s) + 'px';
  canvas.style.height = Math.floor(VIEW_H * s) + 'px';
  canvas.width = Math.round(VIEW_W * s * dpr); canvas.height = Math.round(VIEW_H * s * dpr);
  viewScale = s * dpr;
}
addEventListener('resize', resize); resize();

const Save = {
  data: { best: 0, furthest: 0, endless: false, music: true, sfx: true },
  load() { try { Object.assign(this.data, JSON.parse((localStorage.getItem('barrack.save') || localStorage.getItem('bulwark.save')) || '{}')); } catch (e) { } },
  write() { try { localStorage.setItem('barrack.save', JSON.stringify(this.data)); } catch (e) { } },
};
Save.load();
Sound.sfxOn = Save.data.sfx; Sound.musicOn = Save.data.music;

const G = {
  state: 'title', clock: 0, stateT: 0,
  grid: new Grid(),
  enemies: [], boss: null, pickups: [], sparks: [], particles: [], texts: [], arms: [],
  cursor: { cx: 24, cy: 16, orient: 'v' },
  mouse: { x: 0, y: 0, seen: false },
  keysHeld: {}, repeatT: 0, repeatDir: null,
  lives: 0, score: 0, levelScore: 0, levelMult: 1, levelIndex: 0, level: null,
  chain: 0, lastCapture: -99, levelTime: 0,
  overdrive: 0, stasis: 0, lightning: 0, shield: false,
  shake: 0, flash: 0, flashColor: '#ff2040', freeze: 0,
  giftsLeft: 0, giftT: 0, coinT: 0,
  reveal: null, bgLayer: null, fillLayer: null, fillCtx: null, shown: new Uint8Array(COLS * ROWS),
  pending: [], pops: [], edgePath: null, edgeDirty: true,
  menu: null, tally: null, dyingT: 0, deco: [],

  // ── lifecycle ───────────────────────────────────────────
  newRun(levelIndex, keepScore) {
    this.lives = TUNE.startLives;
    if (!keepScore) this.score = 0;
    this.loadLevel(levelIndex);
  },

  isEndless() { return this.levelIndex >= LEVELS.length; },
  stageLabel() {
    return this.isEndless() ? `ENDLESS ${this.levelIndex - LEVELS.length + 1}` : `STAGE ${this.levelIndex + 1}`;
  },

  loadLevel(i) {
    this.levelIndex = i;
    this.level = i < LEVELS.length ? LEVELS[i] : endlessLevel(i - LEVELS.length + 1);
    const L = this.level;
    const speedMul = L.speedMul || 1;
    this.grid.reset();
    this.enemies = []; this.boss = null; this.pickups = []; this.sparks = []; this.particles = []; this.texts = []; this.arms = [];
    this.levelScore = 0; this.levelMult = 1; this.chain = 0; this.lastCapture = -99; this.levelTime = 0;
    this.clearAt = 0; this.overdrive = 0; this.stasis = 0; this.lightning = 0; this.shield = false;
    this.giftsLeft = L.gifts; this.giftT = rand(5, 9); this.coinT = rand(10, 15);
    const hue = levelHue(i);
    this.hue = hue;
    this.reveal = revealFor(i, hue, !!L.boss);
    this.bgLayer = genBackground(hue);
    [this.fillLayer, this.fillCtx] = makeLayer();
    this.shown.fill(0); this.pending = []; this.pops = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (this.grid.get(x, y)) this.showCell(x, y);

    const spots = [];
    const place = (r, minD) => {
      for (let tries = 0; tries < 400; tries++) {
        const x = rand(CELL * 3, FIELD_W - CELL * 3), y = rand(CELL * 3, FIELD_H - CELL * 3);
        if (spots.every(([sx, sy]) => Math.hypot(sx - x, sy - y) > minD)) { spots.push([x, y]); return [x, y]; }
      }
      return [FIELD_W / 2 + rand(-50, 50), FIELD_H / 2 + rand(-50, 50)];
    };
    if (L.boss) {
      this.boss = new Warden(FIELD_W / 2, FIELD_H / 2, speedMul);
      spots.push([FIELD_W / 2, FIELD_H / 2]); spots.push([FIELD_W / 2 + 1, FIELD_H / 2]);
      this.boss.startArea = INTERIOR; this.boss.area = INTERIOR; this.boss.spawnT = 0;
    }
    for (const [type, n] of Object.entries(L.enemies)) {
      for (let k = 0; k < n; k++) {
        const [x, y] = place(8, L.boss ? 110 : 90);
        const e = new Enemy(type, x, y, speedMul); e.spawnT = 0;
        this.enemies.push(e);
      }
    }
    this.cursor.cx = COLS >> 1; this.cursor.cy = ROWS >> 1;
    Music.setMood(L.boss ? 'boss' : 'calm');
    this.setState('intro');
  },

  setState(s) {
    this.state = s; this.stateT = 0; this.menu = null;
    if (s === 'title') { Music.setMood('title'); this.buildTitleMenu(); this.makeDeco(); }
    if (s === 'paused') this.menu = makeMenu([
      ['RESUME', () => this.setState('play')],
      ['RESTART STAGE', () => { this.lives = Math.max(this.lives, TUNE.startLives); this.loadLevel(this.levelIndex); }],
      [`MUSIC: ${Sound.musicOn ? 'ON' : 'OFF'}`, () => { toggleMusic(); this.setState('paused'); this.menu.sel = 2; }],
      [`SOUND: ${Sound.sfxOn ? 'ON' : 'OFF'}`, () => { toggleSfx(); this.setState('paused'); this.menu.sel = 3; }],
      ['QUIT TO TITLE', () => this.setState('title')],
    ], 300);
    if (s === 'over') this.menu = makeMenu([
      [`RETRY ${this.stageLabel()}`, () => { this.newRun(this.levelIndex, false); }],
      ['TITLE', () => this.setState('title')],
    ], 380);
    if (s === 'victory') this.menu = makeMenu([
      ['ENDLESS MODE', () => { this.lives = Math.max(this.lives, TUNE.startLives); this.loadLevel(LEVELS.length); }],
      ['TITLE', () => this.setState('title')],
    ], 420);
  },

  buildTitleMenu() {
    const items = [['NEW GAME', () => this.newRun(0)]];
    const f = Math.min(Save.data.furthest, LEVELS.length - 1);
    if (f > 0) items.push([`CONTINUE · STAGE ${f + 1}`, () => this.newRun(f)]);
    if (Save.data.endless) items.push(['ENDLESS MODE', () => this.newRun(LEVELS.length)]);
    items.push([`MUSIC: ${Sound.musicOn ? 'ON' : 'OFF'}`, () => { toggleMusic(); this.buildTitleMenu(); this.menu.sel = items.length - 2; }]);
    items.push([`SOUND: ${Sound.sfxOn ? 'ON' : 'OFF'}`, () => { toggleSfx(); this.buildTitleMenu(); this.menu.sel = items.length - 1; }]);
    this.menu = makeMenu(items, 292);
  },

  makeDeco() {
    this.grid.reset();
    this.deco = [];
    const types = ['drifter', 'skitter', 'splitter', 'volatile', 'seeker', 'drifter', 'skitter', 'seeker'];
    types.forEach(t => this.deco.push(new Enemy(t, rand(60, FIELD_W - 60), rand(60, FIELD_H - 60), 0.7)));
    this.hue = THEME.baseHue;
    this.bgLayer = genBackground(this.hue);
  },

  // ── wall building ──────────────────────────────────────
  launch() {
    const { cx, cy, orient } = this.cursor;
    if (this.arms.length) { Sound.play('deny'); return; }
    if (this.grid.get(cx, cy)) { Sound.play('deny'); this.floatText((cx + 0.5) * CELL, (cy + 0.5) * CELL - 10, 'BLOCKED', '#ff8080', 0.5, 11); return; }
    const fast = this.overdrive > 0;
    if (fast) this.overdrive--;
    const mk = (dx, dy) => { const a = new Arm(cx, cy, dx, dy); a.fast = fast; return a; };
    this.arms = orient === 'h' ? [mk(-1, 0), mk(1, 0)] : [mk(0, -1), mk(0, 1)];
    Sound.play('build');
    // Skitters near the launch point get spooked
    const ox = (cx + 0.5) * CELL, oy = (cy + 0.5) * CELL;
    for (const e of this.enemies) {
      if (e.type !== 'skitter' || e.dead) continue;
      const perp = orient === 'h' ? Math.abs(e.y - oy) : Math.abs(e.x - ox);
      if (Math.hypot(e.x - ox, e.y - oy) < TUNE.skitterRadius || perp < CELL * 2.5) {
        e.startle(); Sound.play('skitter');
        this.burst(e.x, e.y, ENEMY.skitter.color, 5, 80);
      }
    }
  },

  rotate() {
    this.cursor.orient = this.cursor.orient === 'h' ? 'v' : 'h';
    Sound.play('rotate');
  },

  hostiles() {
    const out = this.enemies.filter(e => !e.dead);
    if (this.boss && !this.boss.dead && this.boss.dying < 0) out.push(this.boss);
    return out;
  },

  nearestTip(x, y) {
    let best = null, bd = Infinity;
    for (const a of this.arms) {
      if (a.dead || a.complete) continue;
      const t = a.tip(), d = Math.hypot(t[0] - x, t[1] - y);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  },

  updateArms(dt) {
    const base = TUNE.wallSpeed * (1 + this.lightning);
    for (const a of this.arms) {
      if (a.dead || a.done) continue;
      a.grow(dt, base * (a.fast ? TUNE.overdriveMul : 1), this.grid);
      const [x0, y0, x1, y1] = a.rect();
      // pickups touched by a growing wall are collected
      for (const p of this.pickups) if (!p.dead && circleRect(p.x, p.y, p.r, x0, y0, x1, y1)) this.collect(p);
      // hostile contact breaks the arm
      let hitBy = null;
      for (const h of this.hostiles()) if (h.spawnT <= 0.3 && circleRect(h.x, h.y, h.r, x0, y0, x1, y1)) { hitBy = h; break; }
      if (!hitBy) for (const s of this.sparks) if (!s.dead && circleRect(s.x, s.y, s.r, x0, y0, x1, y1)) { hitBy = s; s.dead = true; break; }
      if (hitBy) { this.breakArm(a, hitBy); continue; }
      if (a.complete) this.completeArm(a);
    }
    if (this.arms.length && this.arms.every(a => a.dead || a.done)) this.arms = [];
  },

  breakArm(a, by) {
    a.dead = true;
    const [x0, y0, x1, y1] = a.rect();
    for (let i = 0; i < 26; i++) {
      const px = rand(x0, x1), py = rand(y0, y1);
      this.particles.push({ x: px, y: py, vx: rand(-160, 160), vy: rand(-160, 160), life: rand(0.4, 0.9), max: 0.9, color: i % 2 ? '#ff5a6a' : '#ffffff', size: rand(1.5, 3.5) });
    }
    if (by && by.type === 'splitter') this.split(by);
    if (this.shield) {
      this.shield = false; Sound.play('shield');
      this.floatText((x0 + x1) / 2, (y0 + y1) / 2, 'SHIELD ABSORBED', '#8dffb4', 1.2);
      this.shake = 6;
      return;
    }
    this.lives--; Sound.play('break');
    this.shake = 12; this.flash = 0.35; this.flashColor = '#ff2040'; this.freeze = 0.12;
    this.chain = 0;
    this.floatText((x0 + x1) / 2, (y0 + y1) / 2, this.lives > 0 ? '-1 LIFE' : 'BREACHED', '#ff6a7a', 1.2);
    if (this.lives <= 0) { this.arms.forEach(x => x.dead = true); this.setState('dying'); Sound.play('gameover'); }
  },

  completeArm(a) {
    a.done = true;
    const cells = a.cells();
    for (const [x, y] of cells) if (this.grid.fill(x, y)) this.queueShow(x, y, 0);
    Sound.play('complete');
    this.shake = Math.max(this.shake, 2.5);
    const [x0, y0, x1, y1] = a.rect();
    for (let i = 0; i < 10; i++) this.particles.push({ x: rand(x0, x1), y: rand(y0, y1), vx: rand(-40, 40), vy: rand(-40, 40), life: 0.5, max: 0.5, color: '#bff4ff', size: 2 });
    // Splitters rattled by a wall sealing right beside them burst
    for (const e of this.enemies) {
      if (e.dead || e.type !== 'splitter') continue;
      if (circleRect(e.x, e.y, e.r + TUNE.splitterRattle, x0, y0, x1, y1)) this.split(e);
    }
    for (const h of this.hostiles()) unstick(h, this.grid);
    this.resolveCapture((x0 + x1) / 2, (y0 + y1) / 2);
  },

  split(e) {
    if (e.dead) return;
    e.dead = true;
    Sound.play('split');
    this.burst(e.x, e.y, ENEMY.splitter.color, 16, 140);
    this.floatText(e.x, e.y - 12, 'SPLIT!', '#8dff7a', 0.9);
    const a = Math.atan2(e.vy, e.vx);
    for (const s of [-1, 1]) {
      const n = new Enemy('drifter', e.x, e.y, this.level.speedMul || 1);
      const aa = a + s * 0.9;
      n.vx = Math.cos(aa) * n.baseSpeed; n.vy = Math.sin(aa) * n.baseSpeed; n.spawnT = 0.35;
      unstick(n, this.grid);
      this.enemies.push(n);
    }
  },

  spawnEnemy(type, x, y, fromBoss) {
    const e = new Enemy(type, x, y, this.level.speedMul || 1);
    if (fromBoss) e.spawnT = 0.6;
    unstick(e, this.grid);
    this.enemies.push(e);
    this.burst(x, y, ENEMY[type].color, 8, 90);
    return e;
  },

  // Flood-fill the field; every region with no hostile inside is captured.
  resolveCapture(wx, wy, silent) {
    const R = this.grid.regions();
    const hs = this.hostiles();
    const occ = new Map();
    for (const h of hs) {
      const l = this.grid.regionOf(h, R.label);
      h._region = l;
      if (l >= 0) occ.set(l, (occ.get(l) || 0) + 1);
    }
    let captured = 0;
    for (let id = 0; id < R.sizes.length; id++) {
      if (occ.has(id)) continue;
      for (const idx of R.cells[id]) {
        const x = idx % COLS, y = (idx / COLS) | 0;
        if (this.grid.fill(x, y)) {
          captured++;
          const d = Math.hypot((x + 0.5) * CELL - wx, (y + 0.5) * CELL - wy);
          this.queueShow(x, y, Math.min(0.6, d / 900));
        }
      }
    }
    // pickups sealed inside captured space
    for (const p of this.pickups) {
      if (!p.dead && this.grid.get(Math.floor(p.x / CELL), Math.floor(p.y / CELL))) this.collect(p);
    }
    if (captured > 0 && !silent) {
      const chainOn = this.clock - this.lastCapture < TUNE.chainWindow;
      this.chain = chainOn ? Math.min(TUNE.chainMax, this.chain + 1) : 1;
      this.lastCapture = this.clock;
      const pts = captured * 10 * this.chain;
      this.addScore(pts);
      Sound.chainPitch = (this.chain - 1) * 0.12;
      Sound.play('capture', captured);
      this.floatText(wx, wy - 8, `+${pts}`, '#ffffff', 1.0, 15 + Math.min(10, captured / 40));
      if (this.chain > 1) this.floatText(wx, wy + 12, `CHAIN ×${this.chain}`, '#ffd84a', 1.0, 12);
      if (captured >= 220) { this.addScore(1000); this.floatText(wx, wy - 30, 'MASSIVE! +1000', '#7fffd4', 1.4, 16); this.shake = Math.max(this.shake, 6); }
    }
    // post-capture reactions
    const count = occ;
    for (const e of this.enemies) {
      if (e.dead || e._region < 0) continue;
      const size = R.sizes[e._region];
      if (e.type === 'volatile' && e.fuse < 0 && size <= TUNE.volatileTrapCells) {
        e.fuse = TUNE.volatileFuse;
        this.floatText(e.x, e.y - 14, 'TRAPPED!', '#ff9a6a', 1.0);
      }
      if (!e.isolated && count.get(e._region) === 1 && size <= TUNE.isolateMaxCells && !(this.boss && this.boss._region === e._region)) {
        e.isolated = true;
        this.addScore(TUNE.isolateBonus);
        Sound.play('lockdown');
        this.floatText(e.x, e.y - 16, `LOCKDOWN +${TUNE.isolateBonus}`, '#9fe6ff', 1.3, 12);
      }
    }
    if (this.boss && !this.boss.dead && this.boss._region >= 0) this.boss.setArea(R.sizes[this.boss._region], this);
    this.checkClear();
  },

  checkClear() {
    if (this.state !== 'play') return;
    if (!this.level.boss && this.grid.frac() >= TARGET) this.levelClear();
  },

  detonate(v) {
    v.dead = true;
    Sound.play('explode');
    this.shake = 16; this.flash = 0.25; this.flashColor = '#ffb060'; this.freeze = 0.08;
    this.burst(v.x, v.y, '#ffb347', 40, 320); this.burst(v.x, v.y, '#ffffff', 16, 200);
    this.rings.push({ x: v.x, y: v.y, r: 4, max: TUNE.volatileBlast, life: 0.45 });
    let kills = 0;
    for (const e of this.enemies) {
      if (e.dead || e === v) continue;
      if (Math.hypot(e.x - v.x, e.y - v.y) < TUNE.volatileBlast) {
        e.dead = true; kills++;
        this.burst(e.x, e.y, ENEMY[e.type].color, 14, 160);
      }
    }
    for (const s of this.sparks) if (Math.hypot(s.x - v.x, s.y - v.y) < TUNE.volatileBlast) s.dead = true;
    const pts = 250 + kills * 400;
    this.addScore(pts);
    this.floatText(v.x, v.y - 10, kills ? `DETONATION ×${kills}  +${pts}` : `DETONATED +${pts}`, '#ffb347', 1.5, 14);
    this.resolveCapture(v.x, v.y, false);
  },

  bossDefeated(b) {
    b.dead = true;
    Sound.play('explode'); Sound.play('victory');
    this.shake = 24; this.flash = 0.6; this.flashColor = '#ffffff';
    this.burst(b.x, b.y, ENEMY.warden.color, 80, 420); this.burst(b.x, b.y, '#ffffff', 40, 300);
    this.rings.push({ x: b.x, y: b.y, r: 10, max: 400, life: 0.9 });
    for (const e of this.enemies) if (!e.dead) { e.dead = true; this.burst(e.x, e.y, ENEMY[e.type].color, 10, 140); }
    this.sparks = [];
    this.addScore(10000);
    this.floatText(b.x, b.y, 'WARDEN DESTROYED +10000', '#ffffff', 2.5, 20);
    // reveal everything that's left
    for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
      if (this.grid.fill(x, y)) this.queueShow(x, y, Math.min(1.2, Math.hypot((x + .5) * CELL - b.x, (y + .5) * CELL - b.y) / 500));
    }
    this.boss = null;
    this.clearAt = this.clock + 1.4;
  },

  levelClear() {
    const frac = this.grid.frac();
    const pctBonus = Math.max(0, Math.round((frac - TARGET) * 100)) * 200;
    const timeBonus = Math.max(0, Math.round(TUNE.timeBonusPar - this.levelTime)) * 25;
    const lifeBonus = this.lives * 150;
    const sub = this.levelScore + pctBonus + timeBonus + lifeBonus;
    const total = Math.round(sub * this.levelMult);
    this.tally = { capture: this.levelScore, pctBonus, timeBonus, lifeBonus, mult: this.levelMult, total, frac,
      final: this.levelIndex === LEVELS.length - 1 };
    this.score += total; this.levelScore = 0;
    this.lives = Math.min(TUNE.maxLives, this.lives + 1);
    Save.data.best = Math.max(Save.data.best, this.score);
    if (this.levelIndex + 1 < LEVELS.length) Save.data.furthest = Math.max(Save.data.furthest, this.levelIndex + 1);
    if (this.tally.final) Save.data.endless = true;
    Save.write();
    this.arms = []; this.sparks = [];
    for (const e of this.enemies) if (!e.dead) { e.dead = true; this.burst(e.x, e.y, ENEMY[e.type].color, 12, 150); }
    for (const p of this.pickups) if (!p.dead) this.burst(p.x, p.y, p.color(), 8, 100);
    this.enemies = []; this.pickups = [];
    if (!this.tally.final) Sound.play('clear');
    this.setState('clear');
  },

  nextLevel() {
    if (this.tally && this.tally.final) { this.setState('victory'); return; }
    this.loadLevel(this.levelIndex + 1);
  },

  addScore(n) { this.levelScore += n; },

  collect(p) {
    if (p.dead) return;
    p.dead = true;
    this.burst(p.x, p.y, p.color(), 18, 160);
    if (p.kind === 'coin') {
      this.levelMult = clamp(this.levelMult * p.value, 0.25, 8);
      if (p.value < 1) { Sound.play('badcoin'); this.floatText(p.x, p.y - 12, 'SCORE HALVED ½', '#ff6070', 1.4); }
      else { Sound.play('coin'); this.floatText(p.x, p.y - 12, `STAGE SCORE ×${p.value}`, '#ffd84a', 1.4); }
      return;
    }
    Sound.play('pickup');
    const k = p.value;
    this.floatText(p.x, p.y - 12, GIFTS[k].name, GIFTS[k].color, 1.4, 13);
    if (k === 'overdrive') this.overdrive += 3;
    if (k === 'stasis') this.stasis = TUNE.stasisTime;
    if (k === 'lightning') this.lightning = Math.min(TUNE.lightningMax, this.lightning + TUNE.lightningStep);
    if (k === 'life') this.lives = Math.min(TUNE.maxLives, this.lives + 1);
    if (k === 'shield') this.shield = true;
  },

  spawnPickup(kind, value) {
    for (let tries = 0; tries < 200; tries++) {
      const cx = 2 + Math.floor(Math.random() * (COLS - 4)), cy = 2 + Math.floor(Math.random() * (ROWS - 4));
      if (this.grid.get(cx, cy)) continue;
      const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
      if (circleHitsSolid(x, y, 7, this.grid)) continue;
      if (Math.hypot(cx - this.cursor.cx, cy - this.cursor.cy) < 4) continue;
      const p = new Pickup(kind, value, x, y);
      this.pickups.push(p);
      this.burst(x, y, p.color(), 10, 80);
      return;
    }
  },

  // ── effects ─────────────────────────────────────────────
  rings: [],
  burst(x, y, color, n, spd) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = rand(0.2, 1) * spd;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.8), max: 0.8, color, size: rand(1.5, 3.2) });
    }
  },
  floatText(x, y, s, color, life = 1, size = 13) {
    this.texts.push({ x: clamp(x, 70, FIELD_W - 70), y: clamp(y, 20, FIELD_H - 10), s, color, life, max: life, size });
  },

  queueShow(x, y, delay) { this.pending.push({ x, y, at: this.clock + delay }); },
  showCell(x, y) {
    const i = y * COLS + x;
    if (this.shown[i]) return;
    this.shown[i] = 1;
    const border = x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1;
    drawTile(this.fillCtx, this.reveal, x, y, border, this.hue);
    if (!border) this.pops.push({ x, y, t: 0 });
    this.edgeDirty = true;
  },
  processPending() {
    if (!this.pending.length) return;
    const keep = [];
    for (const p of this.pending) { if (p.at <= this.clock) this.showCell(p.x, p.y); else keep.push(p); }
    this.pending = keep;
  },
  buildEdges() {
    const p = new Path2D(), s = this.shown;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (!s[y * COLS + x]) continue;
      const px = x * CELL, py = y * CELL;
      if (x > 0 && !s[y * COLS + x - 1]) { p.moveTo(px, py); p.lineTo(px, py + CELL); }
      if (x < COLS - 1 && !s[y * COLS + x + 1]) { p.moveTo(px + CELL, py); p.lineTo(px + CELL, py + CELL); }
      if (y > 0 && !s[(y - 1) * COLS + x]) { p.moveTo(px, py); p.lineTo(px + CELL, py); }
      if (y < ROWS - 1 && !s[(y + 1) * COLS + x]) { p.moveTo(px, py + CELL); p.lineTo(px + CELL, py + CELL); }
    }
    this.edgePath = p; this.edgeDirty = false;
  },

  // ── update ──────────────────────────────────────────────
  update(dt) {
    this.clock += dt; this.stateT += dt;
    this.shake = Math.max(0, this.shake - dt * 40);
    this.flash = Math.max(0, this.flash - dt);
    this.updateEffects(dt);
    this.processPending();

    switch (this.state) {
      case 'title':
        for (const e of this.deco) e.update(dt, this);
        break;
      case 'intro':
        if (this.stateT > 4.5) this.setState('play');
        break;
      case 'play':
        this.updatePlay(dt);
        break;
      case 'dying':
        if (this.stateT > 1.4) {
          this.score += Math.round(this.levelScore * this.levelMult); this.levelScore = 0;
          Save.data.best = Math.max(Save.data.best, this.score); Save.write();
          this.setState('over');
        }
        break;
    }
  },

  updatePlay(dt) {
    this.handleKeyRepeat(dt);
    if (this.clearAt && this.clock >= this.clearAt) { this.clearAt = 0; this.levelClear(); return; }
    if (this.freeze > 0) { this.freeze -= dt; return; }
    this.levelTime += dt;
    if (this.stasis > 0) this.stasis -= dt;
    if (this.clock - this.lastCapture > TUNE.chainWindow) this.chain = 0;

    // pickups spawning
    this.giftT -= dt;
    if (this.giftT <= 0 && this.giftsLeft > 0) { this.giftsLeft--; this.giftT = rand(9, 15); this.spawnPickup('gift', pickWeighted(GIFT_WEIGHTS)); }
    if (this.level.coins) {
      this.coinT -= dt;
      if (this.coinT <= 0) { this.coinT = rand(14, 22); this.spawnPickup('coin', pickWeighted(COIN_VALUES).v); }
    }

    for (const e of this.enemies) if (!e.dead) e.update(dt, this);
    if (this.boss && !this.boss.dead) this.boss.update(dt, this);
    for (const p of this.pickups) if (!p.dead) p.update(dt, this);
    const slow = this.stasis > 0 ? TUNE.stasisSlow : 1;
    for (const s of this.sparks) {
      s.x += s.vx * dt * slow; s.y += s.vy * dt * slow; s.life -= dt;
      if (s.life <= 0 || this.grid.get(Math.floor(s.x / CELL), Math.floor(s.y / CELL))) { s.dead = true; this.burst(s.x, s.y, '#ff7ac0', 4, 60); }
    }
    this.updateArms(dt);
    this.enemies = this.enemies.filter(e => !e.dead);
    this.pickups = this.pickups.filter(p => !p.dead);
    this.sparks = this.sparks.filter(s => !s.dead);
  },

  updateEffects(dt) {
    for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 2.5; p.vy *= 1 - dt * 2.5; p.life -= dt; }
    this.particles = this.particles.filter(p => p.life > 0);
    if (this.particles.length > 1200) this.particles.splice(0, this.particles.length - 1200);
    for (const t of this.texts) { t.y -= dt * 22; t.life -= dt; }
    this.texts = this.texts.filter(t => t.life > 0);
    for (const r of this.rings) { r.life -= dt; }
    this.rings = this.rings.filter(r => r.life > 0);
    for (const p of this.pops) p.t += dt;
    this.pops = this.pops.filter(p => p.t < 0.35);
  },

  // ── input ───────────────────────────────────────────────
  moveCursor(dx, dy) {
    this.cursor.cx = clamp(this.cursor.cx + dx, 1, COLS - 2);
    this.cursor.cy = clamp(this.cursor.cy + dy, 1, ROWS - 2);
  },
  handleKeyRepeat(dt) {
    const k = this.keysHeld;
    const dir = (k.left ? 'l' : '') + (k.right ? 'r' : '') + (k.up ? 'u' : '') + (k.down ? 'd' : '');
    if (!dir) { this.repeatDir = null; return; }
    if (dir !== this.repeatDir) { this.repeatDir = dir; this.repeatT = 0.2; return; }
    this.repeatT -= dt;
    while (this.repeatT <= 0) {
      this.repeatT += k.fast ? 0.025 : 0.05;
      this.moveCursor((k.right ? 1 : 0) - (k.left ? 1 : 0), (k.down ? 1 : 0) - (k.up ? 1 : 0));
    }
  },
};

// ── Menus ───────────────────────────────────────────────────
function makeMenu(items, y) {
  return { items: items.map(([label, fn]) => ({ label, fn })), sel: 0, y, rects: [] };
}
function menuActivate(m) { const it = m.items[m.sel]; if (it) { Sound.play('select'); it.fn(); } }
function toggleMusic() { Sound.setMusic(!Sound.musicOn); Save.data.music = Sound.musicOn; Save.write(); }
function toggleSfx() { Sound.setSfx(!Sound.sfxOn); Save.data.sfx = Sound.sfxOn; Save.write(); }

// ── Input wiring ───────────────────────────────────────────
function toView(ev) {
  const r = canvas.getBoundingClientRect();
  return [(ev.clientX - r.left) / r.width * VIEW_W, (ev.clientY - r.top) / r.height * VIEW_H];
}
const ROT_BTN = { x: 760, y: 34, r: 20 };

canvas.addEventListener('pointermove', ev => {
  const [x, y] = toView(ev);
  G.mouse.x = x; G.mouse.y = y; G.mouse.seen = true;
  const fx = x - FIELD_X, fy = y - FIELD_Y;
  if (fx >= 0 && fy >= 0 && fx < FIELD_W && fy < FIELD_H) {
    G.cursor.cx = clamp(Math.floor(fx / CELL), 1, COLS - 2);
    G.cursor.cy = clamp(Math.floor(fy / CELL), 1, ROWS - 2);
  }
  if (G.menu) G.menu.rects.forEach((rc, i) => { if (x > rc[0] && x < rc[0] + rc[2] && y > rc[1] && y < rc[1] + rc[3] && G.menu.sel !== i) { G.menu.sel = i; Sound.play('menu'); } });
});

canvas.addEventListener('pointerdown', ev => {
  Sound.init();
  const [x, y] = toView(ev);
  G.mouse.x = x; G.mouse.y = y;
  if (ev.button === 2) { if (G.state === 'play') G.rotate(); return; }
  if (ev.button !== 0) return;
  if (G.menu) {
    const i = G.menu.rects.findIndex(rc => x > rc[0] && x < rc[0] + rc[2] && y > rc[1] && y < rc[1] + rc[3]);
    if (i >= 0) { G.menu.sel = i; menuActivate(G.menu); }
    return;
  }
  if (G.state === 'intro' && G.stateT > 0.35) { G.setState('play'); return; }
  if (G.state === 'clear' && G.stateT > 1.2) { G.nextLevel(); return; }
  if (G.state === 'play') {
    if (Math.hypot(x - ROT_BTN.x, y - ROT_BTN.y) < ROT_BTN.r) { G.rotate(); return; }
    const fx = x - FIELD_X, fy = y - FIELD_Y;
    if (fx >= 0 && fy >= 0 && fx < FIELD_W && fy < FIELD_H) {
      G.cursor.cx = clamp(Math.floor(fx / CELL), 1, COLS - 2);
      G.cursor.cy = clamp(Math.floor(fy / CELL), 1, ROWS - 2);
      G.launch();
    }
  }
});
canvas.addEventListener('contextmenu', ev => ev.preventDefault());
let wheelLock = 0;
canvas.addEventListener('wheel', ev => {
  ev.preventDefault();
  if (G.state === 'play' && performance.now() - wheelLock > 140) { wheelLock = performance.now(); G.rotate(); }
}, { passive: false });

const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
};
addEventListener('keydown', ev => {
  Sound.init();
  const dirKey = KEYMAP[ev.code];
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(ev.code)) ev.preventDefault();
  if (ev.code === 'KeyM') { toggleMusic(); if (G.state === 'title') G.buildTitleMenu(); return; }
  if (ev.code === 'KeyN') { toggleSfx(); if (G.state === 'title') G.buildTitleMenu(); return; }
  const confirm = ['Space', 'Enter', 'NumpadEnter', 'KeyJ', 'KeyZ'].includes(ev.code);
  if (G.menu) {
    if (dirKey === 'up') { G.menu.sel = (G.menu.sel + G.menu.items.length - 1) % G.menu.items.length; Sound.play('menu'); }
    if (dirKey === 'down') { G.menu.sel = (G.menu.sel + 1) % G.menu.items.length; Sound.play('menu'); }
    if (confirm && !ev.repeat) menuActivate(G.menu);
    if ((ev.code === 'Escape' || ev.code === 'KeyP') && G.state === 'paused') G.setState('play');
    return;
  }
  if (G.state === 'intro' && confirm && G.stateT > 0.35) { G.setState('play'); return; }
  if (G.state === 'clear' && confirm && G.stateT > 1.2) { G.nextLevel(); return; }
  if (G.state !== 'play') return;
  if (ev.code === 'Escape' || ev.code === 'KeyP') { G.setState('paused'); return; }
  if (dirKey) {
    G.keysHeld[dirKey] = true;
    if (G.keysHeld.fast) G.shiftMoved = true;
    if (!ev.repeat) G.moveCursor(dirKey === 'right' ? 1 : dirKey === 'left' ? -1 : 0, dirKey === 'down' ? 1 : dirKey === 'up' ? -1 : 0);
  }
  if (ev.key === 'Shift') G.keysHeld.fast = true;
  if (confirm && !ev.repeat) G.launch();
  if (['KeyQ', 'KeyE', 'KeyR', 'KeyX', 'Tab', 'KeyK'].includes(ev.code) && !ev.repeat) G.rotate();
  if ((ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') && !ev.repeat) G.shiftDown = G.clock;
});
addEventListener('keyup', ev => {
  const dirKey = KEYMAP[ev.code];
  if (dirKey) G.keysHeld[dirKey] = false;
  if (ev.key === 'Shift') {
    G.keysHeld.fast = false;
    // A quick tap of Shift rotates; holding Shift while moving = fast cursor.
    if (G.state === 'play' && G.clock - (G.shiftDown || 0) < 0.25 && !G.shiftMoved) G.rotate();
    G.shiftMoved = false;
  }
});
addEventListener('blur', () => { G.keysHeld = {}; if (G.state === 'play') G.setState('paused'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') G.setState('paused'); });

// ── Rendering ───────────────────────────────────────────────
function render() {
  const c = ctx;
  const cur = G.state === 'play' ? 'none' : 'default';
  if (canvas.style.cursor !== cur) canvas.style.cursor = cur;
  c.setTransform(viewScale, 0, 0, viewScale, 0, 0);
  c.fillStyle = '#04050d'; c.fillRect(0, 0, VIEW_W, VIEW_H);
  if (G.state === 'title') { renderTitle(c); return; }

  renderHUD(c);
  c.save();
  const sx = G.shake ? rand(-G.shake, G.shake) * 0.5 : 0, sy = G.shake ? rand(-G.shake, G.shake) * 0.5 : 0;
  c.translate(FIELD_X + sx, FIELD_Y + sy);
  renderField(c);
  c.restore();

  if (G.flash > 0) { c.globalAlpha = G.flash * 0.6; c.fillStyle = G.flashColor; c.fillRect(0, 0, VIEW_W, VIEW_H); c.globalAlpha = 1; }
  if (G.state === 'intro') renderIntro(c);
  if (G.state === 'paused') { dim(c); text(c, 'PAUSED', VIEW_W / 2, 250, 40, '#fff', 'center', 800); renderMenu(c); }
  if (G.state === 'clear') renderClear(c);
  if (G.state === 'over') renderOver(c);
  if (G.state === 'victory') renderVictory(c);
}

function dim(c, a = 0.6) { c.fillStyle = `rgba(3,4,12,${a})`; c.fillRect(0, 0, VIEW_W, VIEW_H); }

function renderField(c) {
  const t = G.clock;
  c.drawImage(G.bgLayer, 0, 0, FIELD_W, FIELD_H);
  c.drawImage(G.fillLayer, 0, 0, FIELD_W, FIELD_H);
  // pop-in highlight on freshly captured cells
  c.globalCompositeOperation = 'lighter';
  for (const p of G.pops) {
    const k = 1 - p.t / 0.35;
    c.fillStyle = `rgba(200,240,255,${k * 0.55})`;
    const s = CELL * (0.6 + 0.4 * (1 - k));
    c.fillRect(p.x * CELL + (CELL - s) / 2, p.y * CELL + (CELL - s) / 2, s, s);
  }
  c.globalCompositeOperation = 'source-over';
  if (G.edgeDirty) G.buildEdges();
  c.save();
  c.strokeStyle = `hsla(${(G.hue + 160) % 360},90%,70%,0.25)`; c.lineWidth = 5; c.stroke(G.edgePath);
  c.strokeStyle = `hsl(${(G.hue + 160) % 360},100%,80%)`; c.lineWidth = 1.5; c.stroke(G.edgePath);
  c.restore();

  // stasis tint
  if (G.stasis > 0) { c.fillStyle = `rgba(110,200,255,${0.06 + 0.03 * Math.sin(t * 6)})`; c.fillRect(0, 0, FIELD_W, FIELD_H); }

  if (G.state === 'play' || G.state === 'intro' || G.state === 'paused') renderCursorPreview(c, t);
  renderArms(c, t);
  for (const p of G.pickups) drawPickup(c, p, t);
  for (const e of G.enemies) drawEnemy(c, e, t, { showBlast: true });
  if (G.boss) drawWarden(c, G.boss, t, G.cursor);
  c.globalCompositeOperation = 'lighter';
  for (const s of G.sparks) { glow(c, s.x, s.y, 12, '#ff4fa8', 0.6); c.fillStyle = '#ffe0f0'; c.beginPath(); c.arc(s.x, s.y, s.r * 0.7, 0, 7); c.fill(); }
  for (const p of G.particles) { c.globalAlpha = clamp(p.life / p.max, 0, 1); c.fillStyle = p.color; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
  c.globalAlpha = 1;
  for (const r of G.rings) {
    const k = 1 - r.life / 0.45; c.strokeStyle = `rgba(255,190,120,${Math.max(0, 1 - k)})`; c.lineWidth = 3;
    c.beginPath(); c.arc(r.x, r.y, r.r + (r.max - r.r) * Math.min(1, k), 0, 7); c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
  for (const tx of G.texts) {
    c.globalAlpha = clamp(tx.life / tx.max * 2, 0, 1);
    c.font = `800 ${tx.size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.7)'; c.strokeText(tx.s, tx.x, tx.y);
    c.fillStyle = tx.color; c.fillText(tx.s, tx.x, tx.y);
  }
  c.globalAlpha = 1;
  if (G.state === 'play' || G.state === 'paused') renderCursor(c, t);
}

function armDanger(a) {
  const [x0, y0, x1, y1] = a.rect();
  for (const h of G.hostiles()) if (circleRect(h.x, h.y, h.r + CELL * 2, x0, y0, x1, y1)) return true;
  return false;
}

function renderArms(c, t) {
  for (const a of G.arms) {
    if (a.dead || a.done) continue;
    const [x0, y0, x1, y1] = a.rect();
    const danger = armDanger(a) && Math.floor(t * 14) % 2;
    const col = a.fast ? '#ffb15c' : danger ? '#ff6a7a' : '#bff4ff';
    const th = CELL * 0.62;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = a.fast ? 'rgba(255,150,60,0.25)' : 'rgba(120,220,255,0.22)';
    if (a.dx) c.fillRect(x0, (y0 + y1) / 2 - th, x1 - x0, th * 2); else c.fillRect((x0 + x1) / 2 - th, y0, th * 2, y1 - y0);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = col;
    if (a.dx) c.fillRect(x0, (y0 + y1) / 2 - th / 2, x1 - x0, th); else c.fillRect((x0 + x1) / 2 - th / 2, y0, th, y1 - y0);
    // energy stripes
    c.fillStyle = 'rgba(0,40,80,0.35)';
    const off = (t * 60) % 8;
    if (a.dx) for (let x = x0 - 8 + off; x < x1; x += 8) c.fillRect(Math.max(x0, x), (y0 + y1) / 2 - th / 2, 2, th);
    else for (let y = y0 - 8 + off; y < y1; y += 8) c.fillRect((x0 + x1) / 2 - th / 2, Math.max(y0, y), th, 2);
    const [tx, ty] = a.tip();
    c.globalCompositeOperation = 'lighter';
    glow(c, tx, ty, 14, a.fast ? '#ff9a3c' : '#7fe8ff', 0.9);
    c.restore();
  }
}

function previewExtent(cx, cy, dx, dy) {
  let n = 0;
  while (!G.grid.get(cx + dx * (n + 1), cy + dy * (n + 1))) n++;
  return n;
}

function renderCursorPreview(c, t) {
  if (G.arms.length) return;
  const { cx, cy, orient } = G.cursor;
  if (G.grid.get(cx, cy)) return;
  const [dx, dy] = orient === 'h' ? [1, 0] : [0, 1];
  const a = previewExtent(cx, cy, -dx, -dy), b = previewExtent(cx, cy, dx, dy);
  c.save();
  c.strokeStyle = 'rgba(191,244,255,0.28)'; c.lineWidth = 2; c.setLineDash([4, 5]); c.lineDashOffset = -t * 20;
  const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
  c.beginPath();
  c.moveTo(x - dx * (a + 0.5) * CELL, y - dy * (a + 0.5) * CELL);
  c.lineTo(x + dx * (b + 0.5) * CELL, y + dy * (b + 0.5) * CELL);
  c.stroke();
  c.restore();
}

function renderCursor(c, t) {
  const { cx, cy, orient } = G.cursor;
  const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
  const blocked = G.grid.get(cx, cy) || G.arms.length;
  const col = blocked ? 'rgba(255,110,120,0.9)' : G.overdrive > 0 ? '#ffb15c' : '#ffffff';
  c.save(); c.translate(x, y);
  if (orient === 'v') c.rotate(Math.PI / 2);
  c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2; c.lineCap = 'round';
  const L = 13;
  c.beginPath(); c.moveTo(-L, 0); c.lineTo(L, 0); c.stroke();
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * (L + 4), 0); c.lineTo(s * (L - 3), -5); c.lineTo(s * (L - 3), 5); c.closePath(); c.fill(); }
  c.restore();
  c.strokeStyle = col; c.lineWidth = 1;
  c.strokeRect(cx * CELL + 0.5, cy * CELL + 0.5, CELL - 1, CELL - 1);
  if (G.shield) { c.strokeStyle = `rgba(141,255,180,${0.5 + 0.3 * Math.sin(t * 5)})`; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 20, 0, 7); c.stroke(); }
}

function renderHUD(c) {
  const g = c;
  const grd = g.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, '#0d1130'); grd.addColorStop(1, '#070917');
  g.fillStyle = grd; g.fillRect(0, 0, VIEW_W, 66);
  g.fillStyle = 'rgba(127,232,255,0.25)'; g.fillRect(0, 65, VIEW_W, 1);

  text(g, G.stageLabel(), 18, 20, 11, THEME.hudDim, 'left', 700);
  text(g, G.level && G.level.boss ? 'BOSS' : `${G.levelIndex < LEVELS.length ? G.levelIndex + 1 + ' / ' + LEVELS.length : '∞'}`, 18, 42, 20, THEME.hud, 'left', 800);

  text(g, 'SCORE', 112, 20, 11, THEME.hudDim, 'left');
  text(g, String(G.score + Math.round(G.levelScore)).padStart(7, '0'), 112, 42, 20, THEME.hud, 'left', 800);

  // progress / boss bar
  const bx = 262, bw = 250, by = 36, bh = 12;
  g.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(g, bx, by, bw, bh, 6); g.fill();
  if (G.level && G.level.boss) {
    const hp = G.boss ? G.boss.hp : 0;
    text(g, 'THE WARDEN', bx, 20, 11, '#ff7ac0', 'left');
    text(g, `TERRITORY ${G.boss ? Math.round(hp * 100) : 0}%`, bx + bw, 20, 11, THEME.hudDim, 'right');
    const bg = g.createLinearGradient(bx, 0, bx + bw, 0); bg.addColorStop(0, '#ff0077'); bg.addColorStop(1, '#ff9ad0');
    g.fillStyle = bg; roundRect(g, bx, by, Math.max(6, bw * hp), bh, 6); g.fill();
    for (const m of [0.3, 0.62]) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(bx + bw * m, by - 2, 1.5, bh + 4); }
  } else {
    const f = G.grid.frac();
    text(g, 'CAPTURED', bx, 20, 11, THEME.hudDim, 'left');
    text(g, `${Math.floor(f * 100)}% / ${Math.round(TARGET * 100)}%`, bx + bw, 20, 12, f >= TARGET ? '#8dffb4' : THEME.hud, 'right', 800);
    const pg = g.createLinearGradient(bx, 0, bx + bw, 0); pg.addColorStop(0, '#1fb8ff'); pg.addColorStop(1, '#8dffb4');
    g.fillStyle = pg; roundRect(g, bx, by, Math.max(6, bw * Math.min(1, f)), bh, 6); g.fill();
    g.fillStyle = '#ffd84a'; g.fillRect(bx + bw * TARGET, by - 3, 2, bh + 6);
  }

  // lives
  text(g, 'LIVES', 532, 20, 11, THEME.hudDim, 'left');
  if (G.lives <= 6) for (let i = 0; i < G.lives; i++) drawGiftIcon(g, 'life', 539 + i * 15, 42, 0.7, '#ff5f8f');
  else { drawGiftIcon(g, 'life', 539, 42, 0.8, '#ff5f8f'); text(g, '×' + G.lives, 552, 42, 18, THEME.hud, 'left', 800); }

  // multiplier + power-ups
  const m = G.levelMult;
  text(g, 'MULT', 662, 20, 11, THEME.hudDim, 'left');
  text(g, m < 1 ? `×${m}` : `×${m}`, 662, 42, 18, m > 1 ? '#ffd84a' : m < 1 ? '#ff6070' : THEME.hud, 'left', 800);
  let px = 702;
  const icons = [];
  if (G.overdrive) icons.push(['overdrive', String(G.overdrive)]);
  if (G.stasis > 0) icons.push(['stasis', Math.ceil(G.stasis) + 's']);
  if (G.lightning) icons.push(['lightning', '+' + Math.round(G.lightning * 100) + '%']);
  if (G.shield) icons.push(['shield', '']);
  icons.forEach(([k, l], i) => { px = 704 + (i % 2) * 22; drawGiftIcon(g, k, px, i < 2 ? 22 : 48, 0.6, GIFTS[k].color); if (l) text(g, l, px, (i < 2 ? 22 : 48) + 11, 8, GIFTS[k].color); });

  // rotate button (also tells mouse/touch players the orientation)
  const hov = Math.hypot(G.mouse.x - ROT_BTN.x, G.mouse.y - ROT_BTN.y) < ROT_BTN.r;
  g.save(); g.translate(ROT_BTN.x, ROT_BTN.y);
  g.fillStyle = hov ? 'rgba(127,232,255,0.25)' : 'rgba(127,232,255,0.1)';
  g.beginPath(); g.arc(0, 0, ROT_BTN.r, 0, 7); g.fill();
  g.strokeStyle = '#7fe8ff'; g.lineWidth = 1; g.stroke();
  if (G.cursor.orient === 'v') g.rotate(Math.PI / 2);
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(-9, 0); g.lineTo(9, 0); g.stroke();
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 12, 0); g.lineTo(s * 6, -4); g.lineTo(s * 6, 4); g.closePath(); g.fill(); }
  g.restore();

  // chain meter
  if (G.chain > 1 && G.state === 'play') {
    const k = clamp(1 - (G.clock - G.lastCapture) / TUNE.chainWindow, 0, 1);
    g.fillStyle = '#ffd84a'; g.fillRect(bx, 54, bw * k, 2);
    text(g, `CHAIN ×${G.chain}`, bx + bw / 2, 60, 9, '#ffd84a');
  }
}

function renderMenu(c) {
  const m = G.menu; if (!m) return;
  m.rects = [];
  m.items.forEach((it, i) => {
    const y = m.y + i * 40, w = 280, h = 32, x = VIEW_W / 2 - w / 2;
    m.rects.push([x, y - h / 2, w, h]);
    const sel = i === m.sel;
    if (sel) {
      roundRect(c, x, y - h / 2, w, h, 8);
      c.fillStyle = 'rgba(127,232,255,0.16)'; c.fill();
      c.strokeStyle = 'rgba(127,232,255,0.7)'; c.lineWidth = 1.5; c.stroke();
    }
    text(c, it.label, VIEW_W / 2, y + 1, 16, sel ? '#ffffff' : '#9aa6d8', 'center', sel ? 800 : 600);
  });
}

function renderTitle(c) {
  const t = G.clock;
  c.save(); c.translate(FIELD_X, FIELD_Y - 40);
  c.drawImage(G.bgLayer, 0, 0, FIELD_W, FIELD_H + 64);
  const tim = REVEAL_IMAGES[0];
  if (tim.complete && tim.naturalWidth) { c.globalAlpha = 0.35; c.drawImage(tim, 0, 0, FIELD_W, FIELD_H + 64); c.globalAlpha = 1; }
  c.globalAlpha = 0.55;
  for (const e of G.deco) drawEnemy(c, e, t);
  c.globalAlpha = 1;
  c.restore();
  dim(c, 0.35);
  // logo
  const word = 'BARRACK';
  c.save();
  c.font = `900 84px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const total = c.measureText(word).width;
  let x = VIEW_W / 2 - total / 2;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i], w = c.measureText(ch).width;
    const y = 128 + Math.sin(t * 2 + i * 0.6) * 5;
    const hue = (200 + i * 12 + t * 20) % 360;
    c.fillStyle = `hsla(${hue},100%,60%,0.35)`; c.fillText(ch, x + w / 2 + 3, y + 4);
    const g = c.createLinearGradient(0, y - 40, 0, y + 40);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, `hsl(${hue},100%,75%)`); g.addColorStop(1, `hsl(${hue + 40},100%,45%)`);
    c.fillStyle = g; c.fillText(ch, x + w / 2, y);
    x += w;
  }
  c.restore();
  text(c, 'SEAL THE FIELD  ·  TRAP THE SWARM  ·  CRUSH THE WARDEN', VIEW_W / 2, 190, 13, '#9fe6ff', 'center', 600);
  if (Save.data.best) text(c, `BEST ${Save.data.best}`, VIEW_W / 2, 220, 12, '#ffd84a', 'center', 700);
  renderMenu(c);
  panel(c, 130, 488, 540, 90, '#7fe8ff');
  text(c, 'MOUSE', 180, 510, 11, '#7fe8ff', 'left', 800);
  text(c, 'Click: fire wall   ·   Right-click / wheel: rotate', 240, 510, 12, '#c8d2ff', 'left', 500);
  text(c, 'KEYS', 180, 534, 11, '#7fe8ff', 'left', 800);
  text(c, 'Arrows/WASD: move   ·   Space: fire   ·   Q/E/Tab/tap Shift: rotate', 240, 534, 12, '#c8d2ff', 'left', 500);
  text(c, 'Hold Shift: fast cursor   ·   P/Esc: pause   ·   M: music   ·   N: sound', 240, 558, 12, '#8a96c8', 'left', 500);
}

function renderIntro(c) {
  const k = Math.min(1, G.stateT * 4);
  c.globalAlpha = k;
  dim(c, 0.45);
  const L = G.level;
  const intro = L.intro ? ENEMY[L.intro] : null;
  const h = intro ? 200 : 140;
  const y0 = 300 - h / 2;
  panel(c, 180, y0, 440, h, L.boss ? '#ff4fa8' : '#7fe8ff');
  text(c, G.stageLabel(), VIEW_W / 2, y0 + 30, 30, '#ffffff', 'center', 900);
  let y = y0 + 62;
  if (intro) {
    const demo = L.intro === 'warden'
      ? { type: 'warden', x: 230, y: y + 48, r: 21, vx: 1, vy: 0, t: 0, phase: 1, tele: 0, hurt: 0, dying: -1, spawnT: 0 }
      : { type: L.intro, x: 230, y: y + 48, r: ENEMY[L.intro].r * 2, vx: Math.cos(G.clock), vy: Math.sin(G.clock), spawnT: 0, fuse: -1, burst: 0, trail: [] };
    if (L.intro === 'warden') drawWarden(c, demo, G.clock, { cx: 14 + Math.cos(G.clock) * 3, cy: 16 });
    else drawEnemy(c, demo, G.clock);
    text(c, (L.intro === 'warden' ? 'BOSS: ' : 'NEW: ') + intro.name, 280, y + 22, 16, intro.color, 'left', 800);
    wrapText(c, intro.desc, 280, y + 46, 320, 18, 13, '#c8d2ff', 'left');
    y += 110;
  }
  if (L.tip) wrapText(c, L.tip, VIEW_W / 2, y + 6, 400, 18, 13, '#ffd84a');
  const blink = Math.floor(G.clock * 2) % 2;
  if (blink) text(c, 'CLICK OR PRESS SPACE', VIEW_W / 2, y0 + h - 14, 10, '#8a96c8', 'center', 700);
  c.globalAlpha = 1;
}

function renderClear(c) {
  dim(c, Math.min(0.55, G.stateT));
  const T = G.tally; if (!T) return;
  panel(c, 220, 150, 360, 290, '#8dffb4');
  text(c, T.final ? 'THE WARDEN FALLS' : 'STAGE CLEAR', VIEW_W / 2, 186, 28, '#8dffb4', 'center', 900);
  const rows = [
    ['Capture & bonuses', T.capture],
    [`Field ${Math.round(T.frac * 100)}%`, T.pctBonus],
    ['Speed bonus', T.timeBonus],
    ['Lives bonus', T.lifeBonus],
  ];
  const reveal = Math.min(rows.length + 2, Math.floor(G.stateT * 5));
  rows.forEach(([l, v], i) => {
    if (i >= reveal) return;
    text(c, l, 250, 230 + i * 28, 14, '#c8d2ff', 'left', 600);
    text(c, '+' + v, 550, 230 + i * 28, 14, '#ffffff', 'right', 800);
  });
  if (reveal > rows.length) {
    text(c, 'Stage multiplier', 250, 352, 14, '#c8d2ff', 'left', 600);
    text(c, '×' + T.mult, 550, 352, 16, T.mult > 1 ? '#ffd84a' : T.mult < 1 ? '#ff6070' : '#fff', 'right', 800);
  }
  if (reveal > rows.length + 1) {
    text(c, 'TOTAL  +' + T.total, VIEW_W / 2, 392, 20, '#ffd84a', 'center', 900);
    if (G.stateT > 1.2 && Math.floor(G.clock * 2) % 2) text(c, 'CLICK OR PRESS SPACE', VIEW_W / 2, 422, 10, '#8a96c8', 'center', 700);
  }
}

function renderOver(c) {
  dim(c, 0.7);
  text(c, 'BREACHED', VIEW_W / 2, 220, 52, '#ff5a6a', 'center', 900);
  text(c, `SCORE ${G.score}`, VIEW_W / 2, 280, 20, '#ffffff', 'center', 800);
  text(c, `BEST ${Save.data.best}`, VIEW_W / 2, 310, 14, '#ffd84a', 'center', 700);
  renderMenu(c);
}

function renderVictory(c) {
  dim(c, 0.6);
  const t = G.clock;
  for (let i = 0; i < 3; i++) if (Math.random() < 0.1) G.burst(rand(0, FIELD_W), rand(0, FIELD_H * 0.6), `hsl(${rand(0, 360)},100%,70%)`, 20, 200);
  text(c, 'VICTORY', VIEW_W / 2, 200 + Math.sin(t * 2) * 4, 64, '#ffffff', 'center', 900);
  text(c, 'The realm is sealed. The Warden is no more.', VIEW_W / 2, 262, 15, '#c8d2ff', 'center', 500);
  text(c, `FINAL SCORE ${G.score}`, VIEW_W / 2, 310, 22, '#ffd84a', 'center', 900);
  text(c, 'Endless mode unlocked', VIEW_W / 2, 345, 12, '#8dffb4', 'center', 700);
  renderMenu(c);
}

// ── Main loop ───────────────────────────────────────────────
let last = performance.now();
function frame(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
  G.update(dt);
  render();
  requestAnimationFrame(frame);
}
G.setState('title');
requestAnimationFrame(frame);
window.G = G; // handy for debugging in the console
