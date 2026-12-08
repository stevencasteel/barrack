'use strict';
// ─────────────────────────────────────────────────────────────
//  BARRACK — configuration & level data
//  All tuning lives here so the game can be re-skinned/re-balanced
//  without touching the systems code.
// ─────────────────────────────────────────────────────────────

const VIEW_W = 800, VIEW_H = 600;           // logical canvas size
const CELL = 16, COLS = 48, ROWS = 32;       // playfield grid (border included)
const FIELD_X = 16, FIELD_Y = 72;            // playfield offset on canvas
const FIELD_W = COLS * CELL, FIELD_H = ROWS * CELL;
const INTERIOR = (COLS - 2) * (ROWS - 2);    // capturable cells
const TARGET = 0.80;                         // fraction to clear a level

const TUNE = {
  startLives: 3,
  maxLives: 9,
  wallSpeed: 250,          // px/s per arm
  overdriveMul: 3.2,       // wall speed multiplier while Overdrive charges remain
  lightningStep: 0.25,     // +25% wall speed per Lightning (this level only)
  lightningMax: 0.75,
  stasisTime: 5,           // seconds enemies are slowed
  stasisSlow: 0.18,
  chainWindow: 4,          // seconds between captures to keep a chain going
  chainMax: 5,
  isolateMaxCells: 120,    // region size that counts as "locked down"
  isolateBonus: 500,
  volatileTrapCells: 64,   // a Volatile detonates when confined to this many cells or fewer
  volatileFuse: 1.3,
  volatileBlast: 6.5 * CELL,
  splitterRattle: 1.4 * CELL,
  skitterRadius: 6 * CELL,
  seekerTurn: 1.5,         // rad/s
  giftLife: 14,
  coinLife: 10,
  timeBonusPar: 75,        // seconds; time bonus counts down from here
};

// Enemy archetypes. Names and looks are original; roles are distilled from
// the classic wall-building genre (plain bouncer, skittish dodger, splitter,
// volatile bomb) plus a new hunter type.
const ENEMY = {
  drifter: {
    name: 'DRIFTER', r: 6, speed: 150, color: '#7fe8ff', glow: '#1fb8ff',
    desc: 'Bounces in straight lines. Breaks any wall still under construction.',
  },
  skitter: {
    name: 'SKITTER', r: 6, speed: 160, color: '#ffd25a', glow: '#ff9d00',
    desc: 'Jumpy. Darts in a new direction when you start a wall near it.',
  },
  splitter: {
    name: 'SPLITTER', r: 7.5, speed: 112, color: '#8dff7a', glow: '#2bd14a',
    desc: 'Bursts into two Drifters if it breaks a wall, or if a wall seals right beside it.',
  },
  volatile: {
    name: 'VOLATILE', r: 6.5, speed: 205, color: '#ff7a52', glow: '#ff2a1a',
    desc: 'Fast and erratic. Trap it in a small pocket and it detonates, taking nearby enemies with it.',
  },
  seeker: {
    name: 'SEEKER', r: 6, speed: 128, color: '#c99bff', glow: '#8a3dff',
    desc: 'Hunts the tips of your walls. Build far away from it, or bait it.',
  },
  warden: {
    name: 'THE WARDEN', r: 21, speed: 66, color: '#ff4fa8', glow: '#ff0077',
    desc: 'Fires spark rings, hatches minions, and hardens as you close in. Crush its territory to destroy it.',
  },
};

// Power-up gifts: drifting crystals you collect by touching them with a
// growing wall or by sealing them inside a captured region.
const GIFTS = {
  overdrive: { name: 'OVERDRIVE', color: '#ff9a3c', desc: 'Next 3 walls fire at triple speed' },
  stasis:    { name: 'STASIS',    color: '#6fd8ff', desc: 'Enemies crawl for 5 seconds' },
  lightning: { name: 'LIGHTNING', color: '#fff36a', desc: 'Walls grow faster this level' },
  life:      { name: 'EXTRA LIFE',color: '#ff5f8f', desc: '+1 life' },
  shield:    { name: 'SHIELD',    color: '#8dffb4', desc: 'Your next broken wall costs nothing' },
};
const GIFT_WEIGHTS = { overdrive: 3, stasis: 3, lightning: 3, life: 1.2, shield: 2 };

// Score multiplier coins (the ½ coin is a trap — avoid sealing it!)
const COIN_VALUES = [ { v: 2, w: 4 }, { v: 3, w: 2 }, { v: 4, w: 1 }, { v: 0.5, w: 3 } ];

// The single realm: a tight 9-stage gauntlet. Each stage introduces or
// combines a threat; stage 9 is the boss.
const LEVELS = [
  { enemies: { drifter: 2 }, gifts: 1, coins: false, intro: 'drifter',
    tip: 'Click to fire a wall. Right-click, mouse wheel or Shift rotates it.' },
  { enemies: { drifter: 3 }, gifts: 2, coins: true,
    tip: 'Seal empty space to capture it. Chain captures quickly for bonus points.' },
  { enemies: { drifter: 2, skitter: 1 }, gifts: 2, coins: true, intro: 'skitter' },
  { enemies: { drifter: 2, skitter: 2 }, gifts: 2, coins: true,
    tip: 'Lock an enemy alone in a small pocket for a LOCKDOWN bonus.' },
  { enemies: { drifter: 2, splitter: 1 }, gifts: 2, coins: true, intro: 'splitter' },
  { enemies: { drifter: 3, volatile: 1 }, gifts: 2, coins: true, intro: 'volatile' },
  { enemies: { drifter: 2, skitter: 1, seeker: 1 }, gifts: 3, coins: true, intro: 'seeker' },
  { enemies: { drifter: 2, skitter: 1, splitter: 1, volatile: 1, seeker: 1 }, gifts: 3, coins: true,
    tip: 'Everything at once. Breathe.' },
  { enemies: { drifter: 1 }, boss: true, gifts: 3, coins: true, intro: 'warden',
    tip: 'Shrink the Warden\'s territory until it has nowhere left to go.' },
];

// Endless mode generator (unlocked after the boss).
function endlessLevel(n) {
  const pool = ['drifter', 'skitter', 'splitter', 'volatile', 'seeker'];
  const enemies = { drifter: 2 };
  const extra = 2 + Math.floor(n / 2);
  for (let i = 0; i < extra; i++) {
    const t = pool[Math.floor(Math.random() * pool.length)];
    enemies[t] = (enemies[t] || 0) + 1;
  }
  const boss = n % 4 === 0;
  if (boss) { enemies.drifter = 1 + Math.floor(n / 4); delete enemies.splitter; }
  return { enemies, gifts: 3, coins: true, boss, speedMul: 1 + Math.min(0.5, n * 0.04) };
}

// Palette: one realm, with a hue that drifts a little as you progress.
const THEME = {
  bgTop: '#070a1a', bgBot: '#0d1030',
  grid: 'rgba(120,140,255,0.06)',
  edge: '#9fe6ff',
  hud: '#dfe8ff', hudDim: '#7d88b8',
  baseHue: 222,
};
function levelHue(i) { return (THEME.baseHue + i * 17) % 360; }
