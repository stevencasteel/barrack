'use strict';
// ─────────────────────────────────────────────────────────────
//  Procedural art: revealed backdrop paintings, tiles, sprites.
//  Everything is drawn with canvas primitives — no image assets.
// ─────────────────────────────────────────────────────────────

const LS = 2; // offscreen layer supersampling
const FONT = '"Avenir Next", "Futura", "Trebuchet MS", system-ui, sans-serif';

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function makeLayer() {
  const c = document.createElement('canvas');
  c.width = FIELD_W * LS; c.height = FIELD_H * LS;
  const g = c.getContext('2d'); g.setTransform(LS, 0, 0, LS, 0, 0);
  return [c, g];
}

// Painted backdrops (generated with an image model, downscaled to 2x field
// resolution). If a file is missing or fails to load, the procedural painting
// below is used instead — the game never depends on the assets.
const REVEAL_IMAGES = Array.from({ length: 9 }, (_, i) => {
  const im = new Image(); im.src = `assets/stage${i + 1}.jpg`; return im;
});
function revealFor(i, hue, boss) {
  const im = REVEAL_IMAGES[i % REVEAL_IMAGES.length];
  if (im && im.complete && im.naturalWidth) {
    const [c, g] = makeLayer();
    g.drawImage(im, 0, 0, FIELD_W, FIELD_H);
    return c;
  }
  return genReveal(i + 1, hue, boss);
}

// The picture hidden under the field. Captured cells reveal it.
function genReveal(seed, hue, boss) {
  const [c, g] = makeLayer();
  const R = mulberry32(seed * 9973 + 17);
  const W = FIELD_W, H = FIELD_H;
  const sky = g.createLinearGradient(0, 0, 0, H);
  if (boss) {
    sky.addColorStop(0, 'hsl(330,60%,8%)'); sky.addColorStop(0.55, 'hsl(345,75%,26%)'); sky.addColorStop(1, 'hsl(20,90%,48%)');
  } else {
    sky.addColorStop(0, `hsl(${hue + 25},55%,12%)`);
    sky.addColorStop(0.5, `hsl(${hue - 20},65%,30%)`);
    sky.addColorStop(1, `hsl(${hue - 70},80%,58%)`);
  }
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  // stars
  for (let i = 0; i < 260; i++) {
    const y = Math.pow(R(), 1.6) * H * 0.7;
    g.fillStyle = `rgba(255,255,255,${0.2 + R() * 0.7})`;
    const s = R() < 0.92 ? 1 : 2;
    g.fillRect(R() * W, y, s, s);
  }
  // aurora ribbons
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 3; k++) {
    const by = H * (0.15 + R() * 0.25), amp = 20 + R() * 40, f = 0.004 + R() * 0.006, ph = R() * 6;
    for (let x = 0; x < W; x += 3) {
      const y = by + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.7 + ph * 2) * amp * 0.3;
      const grd = g.createLinearGradient(0, y - 60, 0, y);
      const hh = boss ? 10 + k * 15 : hue + 120 + k * 30;
      grd.addColorStop(0, `hsla(${hh},90%,60%,0)`); grd.addColorStop(1, `hsla(${hh},90%,60%,0.08)`);
      g.fillStyle = grd; g.fillRect(x, y - 60, 3, 60);
    }
  }
  g.globalCompositeOperation = 'source-over';
  // celestial body
  const px = W * (0.2 + R() * 0.6), py = H * (0.18 + R() * 0.15), pr = 40 + R() * 60;
  const pg = g.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
  const ph = boss ? 0 : hue + 170;
  pg.addColorStop(0, `hsl(${ph},80%,85%)`); pg.addColorStop(0.7, `hsl(${ph},55%,50%)`); pg.addColorStop(1, `hsl(${ph},50%,25%)`);
  g.fillStyle = `hsla(${ph},80%,70%,0.12)`; g.beginPath(); g.arc(px, py, pr * 1.6, 0, 7); g.fill();
  g.fillStyle = pg; g.beginPath(); g.arc(px, py, pr, 0, 7); g.fill();
  if (R() < 0.6) { // ring
    g.strokeStyle = `hsla(${ph + 30},70%,80%,0.55)`; g.lineWidth = 3;
    g.beginPath(); g.ellipse(px, py, pr * 1.7, pr * 0.35, -0.3, 0, Math.PI * 2); g.stroke();
  }
  // mountain ranges, back to front
  const layers = 5;
  for (let l = 0; l < layers; l++) {
    const base = H * (0.5 + l * 0.1);
    const amp = 70 - l * 9, f1 = 0.004 + R() * 0.004, f2 = 0.012 + R() * 0.01, p1 = R() * 9, p2 = R() * 9;
    const light = boss ? 6 + (layers - l) * 5 : 8 + (layers - l) * 7;
    g.fillStyle = boss ? `hsl(340,40%,${light}%)` : `hsl(${hue + 10},35%,${light}%)`;
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) {
      const y = base - Math.abs(Math.sin(x * f1 + p1)) * amp - Math.sin(x * f2 + p2) * amp * 0.25;
      g.lineTo(x, y);
    }
    g.lineTo(W, H); g.closePath(); g.fill();
    // haze between layers
    g.fillStyle = boss ? 'rgba(255,60,90,0.05)' : `hsla(${hue - 60},80%,60%,0.05)`;
    g.fillRect(0, base - amp, W, H);
  }
  // a few lit windows / crystals on the front range
  for (let i = 0; i < 40; i++) {
    g.fillStyle = boss ? 'rgba(255,120,80,0.8)' : `hsla(${hue + 150},100%,75%,0.8)`;
    g.fillRect(R() * W, H * (0.88 + R() * 0.1), 2, 2);
  }
  return c;
}

function genBackground(hue) {
  const [c, g] = makeLayer();
  const grd = g.createLinearGradient(0, 0, 0, FIELD_H);
  grd.addColorStop(0, '#070a18'); grd.addColorStop(1, `hsl(${hue},45%,9%)`);
  g.fillStyle = grd; g.fillRect(0, 0, FIELD_W, FIELD_H);
  g.strokeStyle = THEME.grid; g.lineWidth = 1;
  g.beginPath();
  for (let x = 0; x <= COLS; x++) { g.moveTo(x * CELL + 0.5, 0); g.lineTo(x * CELL + 0.5, FIELD_H); }
  for (let y = 0; y <= ROWS; y++) { g.moveTo(0, y * CELL + 0.5); g.lineTo(FIELD_W, y * CELL + 0.5); }
  g.stroke();
  // grid intersection dots
  g.fillStyle = 'rgba(150,170,255,0.10)';
  for (let x = 0; x <= COLS; x += 4) for (let y = 0; y <= ROWS; y += 4) g.fillRect(x * CELL - 1, y * CELL - 1, 3, 3);
  const v = g.createRadialGradient(FIELD_W / 2, FIELD_H / 2, FIELD_H * 0.3, FIELD_W / 2, FIELD_H / 2, FIELD_W * 0.7);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = v; g.fillRect(0, 0, FIELD_W, FIELD_H);
  return c;
}

function drawTile(g, reveal, x, y, border, hue) {
  const px = x * CELL, py = y * CELL;
  if (border) {
    const n = hash2(x, y);
    g.fillStyle = `hsl(${hue},25%,${13 + n * 4}%)`; g.fillRect(px, py, CELL, CELL);
    g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(px, py, CELL, 1);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(px, py + CELL - 1, CELL, 1);
    if ((x + y) % 2 === 0) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(px + 6, py + 6, 4, 4); }
    return;
  }
  g.drawImage(reveal, px * LS, py * LS, CELL * LS, CELL * LS, px, py, CELL, CELL);
  g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(px, py, CELL, 1); g.fillRect(px, py, 1, CELL);
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(px, py + CELL - 1, CELL, 1); g.fillRect(px + CELL - 1, py, 1, CELL);
}

// ── Sprites ─────────────────────────────────────────────────
function glow(c, x, y, r, color, a = 0.5) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalAlpha = a; c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.globalAlpha = 1;
}

function orb(c, x, y, r, color) {
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, color); g.addColorStop(1, shade(color, -0.55));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round((f - r) * p + r); g = Math.round((f - g) * p + g); b = Math.round((f - b) * p + b);
  return `rgb(${r},${g},${b})`;
}

function drawEnemy(c, e, t, opts = {}) {
  const d = ENEMY[e.type];
  const x = e.x, y = e.y, r = e.r;
  const ang = Math.atan2(e.vy || 0.3, e.vx || 1);
  const appear = e.spawnT > 0 ? 1 - e.spawnT / 0.6 : 1;
  c.save();
  if (appear < 1) { c.globalAlpha = appear; }
  c.globalCompositeOperation = 'lighter';
  glow(c, x, y, r * 3.2, d.glow, 0.35);
  c.globalCompositeOperation = 'source-over';
  switch (e.type) {
    case 'drifter':
      orb(c, x, y, r, d.color);
      break;
    case 'skitter': {
      c.strokeStyle = d.color; c.lineWidth = 1.6;
      const spin = t * (e.burst > 0 ? 18 : 6);
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = spin + i * Math.PI / 3;
        c.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
        c.lineTo(x + Math.cos(a) * r * 1.55, y + Math.sin(a) * r * 1.55);
      }
      c.stroke();
      orb(c, x, y, r, d.color);
      // eye
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r * 0.5, 0, 7); c.fill();
      c.fillStyle = '#211'; c.beginPath(); c.arc(x + Math.cos(ang) * r * 0.22, y + Math.sin(ang) * r * 0.22, r * 0.25, 0, 7); c.fill();
      break;
    }
    case 'splitter': {
      const g = c.createRadialGradient(x - 2, y - 2, 1, x, y, r * 1.2);
      g.addColorStop(0, '#eaffd8'); g.addColorStop(0.5, d.color); g.addColorStop(1, '#155a1c');
      c.fillStyle = g; c.beginPath();
      for (let i = 0; i <= 24; i++) {
        const a = i / 24 * Math.PI * 2;
        const rr = r * (1 + 0.13 * Math.sin(a * 3 + t * 5) + 0.07 * Math.sin(a * 5 - t * 7));
        i ? c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      c.fill();
      c.fillStyle = 'rgba(20,80,20,0.8)';
      const s = Math.sin(t * 2) * r * 0.3;
      c.beginPath(); c.arc(x - s, y - r * 0.15, r * 0.22, 0, 7); c.arc(x + s, y + r * 0.2, r * 0.22, 0, 7); c.fill();
      break;
    }
    case 'volatile': {
      const fusing = e.fuse >= 0;
      const pulse = fusing ? (Math.floor(e.fuse * 10) % 2) : 0;
      const rr = r * (fusing ? 1 + (TUNE.volatileFuse - e.fuse) * 0.35 : 1 + Math.sin(t * 12) * 0.06);
      c.strokeStyle = pulse ? '#fff' : '#ffb347'; c.lineWidth = 1.5;
      c.setLineDash([3, 3]); c.lineDashOffset = -t * 30;
      c.beginPath(); c.arc(x, y, rr * 1.6, 0, 7); c.stroke(); c.setLineDash([]);
      orb(c, x, y, rr, pulse ? '#ffffff' : d.color);
      c.fillStyle = pulse ? '#ff2a1a' : '#fff6b0';
      c.beginPath(); c.arc(x, y, rr * 0.35, 0, 7); c.fill();
      if (fusing && opts.showBlast) {
        c.strokeStyle = 'rgba(255,80,60,0.35)'; c.lineWidth = 1;
        c.beginPath(); c.arc(x, y, TUNE.volatileBlast, 0, 7); c.stroke();
      }
      break;
    }
    case 'seeker': {
      if (e.trail && e.trail.length > 1) {
        c.strokeStyle = 'rgba(201,155,255,0.35)'; c.lineWidth = r; c.lineCap = 'round';
        c.beginPath(); c.moveTo(e.trail[0][0], e.trail[0][1]);
        for (const p of e.trail) c.lineTo(p[0], p[1]);
        c.stroke();
      }
      c.translate(x, y); c.rotate(ang);
      const g = c.createLinearGradient(-r, 0, r * 1.6, 0);
      g.addColorStop(0, '#4b1a8a'); g.addColorStop(1, '#f0e0ff');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(r * 1.7, 0); c.lineTo(-r, r * 1.1); c.lineTo(-r * 0.4, 0); c.lineTo(-r, -r * 1.1); c.closePath(); c.fill();
      c.fillStyle = '#ff3df2'; c.beginPath(); c.arc(r * 0.35, 0, 1.8, 0, 7); c.fill();
      break;
    }
  }
  c.restore();
}

function drawWarden(c, b, t, cursor) {
  const x = b.x, y = b.y, r = b.r;
  const d = ENEMY.warden;
  c.save();
  const appear = b.spawnT > 0 ? 1 - b.spawnT : 1;
  c.globalAlpha = clamp(appear, 0, 1);
  const shakeX = b.dying >= 0 ? rand(-3, 3) : 0, shakeY = b.dying >= 0 ? rand(-3, 3) : 0;
  c.translate(x + shakeX, y + shakeY);
  c.globalCompositeOperation = 'lighter';
  glow(c, 0, 0, r * 3, b.tele > 0 ? '#ffffff' : d.glow, 0.25 + (b.tele > 0 ? 0.4 * (1 - b.tele / 0.9) : 0));
  c.globalCompositeOperation = 'source-over';
  // outer rotating segmented ring
  const segs = 8;
  for (let i = 0; i < segs; i++) {
    const a0 = t * (0.6 + b.phase * 0.3) + i / segs * Math.PI * 2;
    c.fillStyle = b.hurt > 0 ? '#ffffff' : i % 2 ? d.color : shade(d.color, -0.3);
    c.beginPath();
    c.arc(0, 0, r, a0, a0 + Math.PI * 2 / segs * 0.75);
    c.arc(0, 0, r * 0.72, a0 + Math.PI * 2 / segs * 0.75, a0, true);
    c.closePath(); c.fill();
  }
  // core
  const cg = c.createRadialGradient(0, 0, 2, 0, 0, r * 0.7);
  cg.addColorStop(0, '#2a0418'); cg.addColorStop(1, '#5a0a35');
  c.fillStyle = cg; c.beginPath(); c.arc(0, 0, r * 0.68, 0, 7); c.fill();
  // eye tracks the cursor
  const ex = (cursor.cx + 0.5) * CELL - x, ey = (cursor.cy + 0.5) * CELL - y;
  const ea = Math.atan2(ey, ex);
  const blink = Math.sin(t * 0.9) > 0.97 ? 0.15 : 1;
  c.fillStyle = '#ffe3f1';
  c.beginPath(); c.ellipse(0, 0, r * 0.45, r * 0.45 * blink, 0, 0, 7); c.fill();
  c.fillStyle = b.phase === 3 ? '#ff1a1a' : b.phase === 2 ? '#ff7a00' : '#c0005a';
  c.beginPath(); c.arc(Math.cos(ea) * r * 0.18, Math.sin(ea) * r * 0.18 * blink, r * 0.22 * blink, 0, 7); c.fill();
  c.fillStyle = '#000';
  c.beginPath(); c.arc(Math.cos(ea) * r * 0.22, Math.sin(ea) * r * 0.22 * blink, r * 0.09 * blink, 0, 7); c.fill();
  // telegraph ring
  if (b.tele > 0) {
    c.strokeStyle = `rgba(255,255,255,${1 - b.tele / 0.9})`; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, r + 4 + b.tele * 20, 0, 7); c.stroke();
  }
  c.restore();
}

function drawPickup(c, p, t) {
  const col = p.color();
  const fade = p.life < 3 ? (Math.floor(p.life * 8) % 2 ? 0.35 : 1) : 1;
  c.save(); c.globalAlpha = fade;
  c.globalCompositeOperation = 'lighter';
  glow(c, p.x, p.y, 20, col, 0.4);
  c.globalCompositeOperation = 'source-over';
  if (p.kind === 'coin') {
    const sx = Math.abs(Math.cos(t * 3 + p.t * 2));
    c.translate(p.x, p.y);
    c.save(); c.scale(Math.max(0.25, sx), 1);
    c.fillStyle = col; c.beginPath(); c.arc(0, 0, 8.5, 0, 7); c.fill();
    c.strokeStyle = shade(col, -0.4); c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 6.5, 0, 7); c.stroke();
    c.restore();
    c.fillStyle = '#2a1600'; c.font = `800 9px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (sx > 0.5) c.fillText(p.value < 1 ? '½' : '×' + p.value, 0, 0.5);
  } else {
    c.translate(p.x, p.y);
    c.rotate(Math.sin(t * 2 + p.t) * 0.3);
    c.fillStyle = col;
    c.beginPath(); c.moveTo(0, -10); c.lineTo(8, 0); c.lineTo(0, 10); c.lineTo(-8, 0); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.beginPath(); c.moveTo(0, -10); c.lineTo(8, 0); c.lineTo(0, 0); c.closePath(); c.fill();
    c.rotate(-Math.sin(t * 2 + p.t) * 0.3);
    drawGiftIcon(c, p.value, 0, 0, 0.55, '#1a1030');
  }
  c.restore();
}

function drawGiftIcon(c, kind, x, y, s, color) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = color; c.strokeStyle = color; c.lineWidth = 2.5; c.lineCap = 'round'; c.lineJoin = 'round';
  switch (kind) {
    case 'overdrive':
      c.beginPath(); c.moveTo(-7, -6); c.lineTo(-1, 0); c.lineTo(-7, 6); c.moveTo(0, -6); c.lineTo(6, 0); c.lineTo(0, 6); c.stroke(); break;
    case 'stasis':
      c.beginPath(); c.arc(0, 0, 6.5, 0, 7); c.stroke();
      c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -4.5); c.moveTo(0, 0); c.lineTo(3, 2); c.stroke(); break;
    case 'lightning':
      c.beginPath(); c.moveTo(2, -9); c.lineTo(-5, 1); c.lineTo(0, 1); c.lineTo(-2, 9); c.lineTo(5, -1); c.lineTo(0, -1); c.closePath(); c.fill(); break;
    case 'life':
      c.beginPath(); c.moveTo(0, 7); c.bezierCurveTo(-10, -1, -5, -9, 0, -4); c.bezierCurveTo(5, -9, 10, -1, 0, 7); c.fill(); break;
    case 'shield':
      c.beginPath(); c.moveTo(0, -8); c.lineTo(7, -5); c.lineTo(6, 3); c.lineTo(0, 8); c.lineTo(-6, 3); c.lineTo(-7, -5); c.closePath(); c.fill(); break;
  }
  c.restore();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

function panel(c, x, y, w, h, accent = '#7fe8ff') {
  c.save();
  roundRect(c, x, y, w, h, 12);
  c.fillStyle = 'rgba(8,10,28,0.88)'; c.fill();
  c.strokeStyle = accent; c.globalAlpha = 0.6; c.lineWidth = 1.5; c.stroke();
  c.restore();
}

function text(c, s, x, y, size, color, align = 'center', weight = 700) {
  c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle';
  c.fillText(s, x, y);
}

function wrapText(c, s, x, y, maxW, lh, size, color, align = 'center') {
  c.font = `500 ${size}px ${FONT}`;
  const words = s.split(' '); let line = '', yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (c.measureText(test).width > maxW && line) { text(c, line, x, yy, size, color, align, 500); line = w; yy += lh; }
    else line = test;
  }
  if (line) text(c, line, x, yy, size, color, align, 500);
  return yy;
}
