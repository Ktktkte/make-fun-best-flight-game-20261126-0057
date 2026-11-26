// Skylark Ridge Run — rendering. One job: draw the world on the canvas — sky,
// ridges, the perspective terrain mesh, runway and river, rings, pickups,
// hazards, clouds and the Skylark herself. No game logic lives here.

import { CONFIG } from './config.js';
import { clamp, lerp } from './random.js';

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Parse a colour we produced ourselves: '#rrggbb' or 'rgb(r,g,b)'. */
function rgbTuple(color) {
  if (color.startsWith('rgb(')) {
    return color
      .slice(4, -1)
      .split(',')
      .map((v) => Number(v.trim()));
  }
  return hexRgb(color);
}

function mixHex(a, b, t) {
  const ca = rgbTuple(a);
  const cb = rgbTuple(b);
  const r = Math.round(lerp(ca[0], cb[0], t));
  const g = Math.round(lerp(ca[1], cb[1], t));
  const bl = Math.round(lerp(ca[2], cb[2], t));
  return `rgb(${r},${g},${bl})`;
}

/** Project a world point into screen space. Returns null when behind the camera. */
function project(cam, dz, dx, dy, w, h, horizonY) {
  if (dz < 8) return null;
  const s = CONFIG.focal / (dz + 60);
  return { x: w / 2 + dx * s, y: horizonY - dy * s, s };
}

function drawSky(ctx, w, h, time, pitch) {
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  grad.addColorStop(0, CONFIG.skyTop);
  grad.addColorStop(0.55, CONFIG.skyMid);
  grad.addColorStop(1, CONFIG.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h * 0.62);

  // Sun, low and warm on the left, clear of the HUD bar.
  const sunX = w * 0.2;
  const sunY = h * 0.22 + Math.sin(time * 0.02) * 4 - pitch * 20;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  glow.addColorStop(0, 'rgba(255, 225, 130, 0.95)');
  glow.addColorStop(0.25, 'rgba(255, 205, 100, 0.55)');
  glow.addColorStop(1, 'rgba(255, 205, 100, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
  ctx.fillStyle = CONFIG.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
  ctx.fill();
}

function drawFarRidges(ctx, w, h, horizonY, dist, parallax, baseColor, amp, seed) {
  ctx.fillStyle = baseColor;
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 2);
  const step = 24;
  for (let x = 0; x <= w; x += step) {
    const t = (x + dist * parallax) * 0.004 + seed;
    const y = horizonY - (Math.sin(t) * 0.5 + Math.sin(t * 2.7 + 1.3) * 0.3 + Math.sin(t * 5.1 + 4) * 0.2) * amp;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, horizonY + 2);
  ctx.closePath();
  ctx.fill();
}

function terrainColor(height, dist, d, xf) {
  let base;
  if (height > 200) base = CONFIG.snow;
  else if (height > 130) base = CONFIG.rock;
  else if (height > 55) base = CONFIG.grassHigh;
  else {
    // Patchy valley fields: two slow sines break the flat green into plots.
    const patch = 0.5 + 0.5 * Math.sin(d * 0.045 + xf * 7.3) * Math.sin(d * 0.013 - xf * 3.1);
    base = mixHex(CONFIG.grassLow, CONFIG.grassHigh, patch);
  }
  const fog = clamp(dist / CONFIG.fogDistance, 0, 0.85);
  return mixHex(base, CONFIG.skyLow, fog);
}

function drawTerrain(ctx, w, h, horizonY, world, cam, time) {
  const rows = CONFIG.meshRows;
  const cols = CONFIG.meshCols;
  const step = CONFIG.meshStep;
  const half = CONFIG.valleyHalfWidth;

  // Precompute projected vertices, far row first (painter's algorithm).
  const verts = [];
  for (let i = rows - 1; i >= 0; i--) {
    const dz = 80 + i * step;
    const d = cam.d + dz;
    const row = [];
    for (let j = 0; j <= cols; j++) {
      const xf = (j / cols) * 2.6 - 1.3; // lateral fraction -1.3..1.3
      const wx = xf * half;
      const height = world.terrainHeight(d, xf);
      const p = project(cam, dz, wx - cam.x * half, height - cam.alt, w, h, horizonY);
      row.push({ x: p ? p.x : w / 2 + xf * w * 0.4, y: p ? p.y : h, height, d, xf });
    }
    verts.push(row);
  }

  // Fill the ground below the mesh so no sky shows through near the camera.
  ctx.fillStyle = mixHex(CONFIG.grassLow, CONFIG.skyLow, 0.25);
  ctx.fillRect(0, horizonY, w, h - horizonY);

  for (let i = 0; i < verts.length - 1; i++) {
    const far = verts[i];
    const near = verts[i + 1];
    for (let j = 0; j < cols; j++) {
      const a = far[j];
      const b = far[j + 1];
      const c = near[j + 1];
      const dPt = near[j];
      const midD = (a.d + dPt.d) / 2;
      const midH = (a.height + b.height + c.height + dPt.height) / 4;
      const midX = (a.xf + b.xf) / 2;

      let fill;
      const onRunway =
        (midD >= CONFIG.runwayStart && midD <= CONFIG.runwayStart + CONFIG.runwayLength) ||
        (midD >= world.landing.d0 && midD <= world.landing.d1);
      if (onRunway && Math.abs(midX * half) < CONFIG.runwayHalfWidth) {
        const dash = Math.floor(midD / 45) % 2 === 0;
        fill = Math.abs(midX * half) < 1.6 && dash ? '#e8e4d8' : CONFIG.asphalt;
      } else if (Math.abs(midX - world.riverX(midD)) < 0.035) {
        fill = CONFIG.river;
      } else {
        fill = terrainColor(midH, midD - cam.d, midD, midX);
      }

      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(dPt.x, dPt.y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawClouds(ctx, w, h, horizonY, world, cam) {
  ctx.save();
  for (const c of world.clouds) {
    const dz = c.d - cam.d;
    if (dz < 20 || dz > 2600) continue;
    const p = project(cam, dz, c.x * CONFIG.valleyHalfWidth - cam.x * CONFIG.valleyHalfWidth, c.alt - cam.alt, w, h, horizonY);
    if (!p) continue;
    const r = c.r * p.s * 1.6;
    if (r < 2) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.42, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x - r * 0.55, p.y + r * 0.08, r * 0.6, r * 0.3, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x + r * 0.55, p.y + r * 0.08, r * 0.6, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRing(ctx, w, h, horizonY, ring, cam, isNext) {
  const dz = ring.d - cam.d;
  if (dz < 12 || dz > 2400) return;
  const p = project(cam, dz, ring.x * CONFIG.valleyHalfWidth - cam.x * CONFIG.valleyHalfWidth, ring.alt - cam.alt, w, h, horizonY);
  if (!p) return;
  const rx = Math.max(3, ring.radius * p.s * 1.9);
  const ry = rx * 0.92;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (ring.passed) {
    ctx.strokeStyle = 'rgba(120, 220, 120, 0.85)';
  } else if (isNext) {
    ctx.strokeStyle = '#ffb02e';
    ctx.shadowColor = '#ff8c00';
    ctx.shadowBlur = 18;
  } else {
    ctx.strokeStyle = 'rgba(255, 176, 46, 0.75)';
  }
  ctx.lineWidth = Math.max(2, rx * 0.14);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Inner chevrons point the way through.
  ctx.strokeStyle = ring.passed ? 'rgba(120,220,120,0.7)' : 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(1.5, rx * 0.05);
  ctx.beginPath();
  ctx.moveTo(-rx * 0.35, -ry * 0.1);
  ctx.lineTo(0, ry * 0.25);
  ctx.lineTo(rx * 0.35, -ry * 0.1);
  ctx.stroke();
  ctx.restore();
}

function drawStar(ctx, w, h, horizonY, star, cam, time) {
  const dz = star.d - cam.d;
  if (dz < 12 || dz > 2400 || star.taken) return;
  const p = project(cam, dz, star.x * CONFIG.valleyHalfWidth - cam.x * CONFIG.valleyHalfWidth, star.alt - cam.alt, w, h, horizonY);
  if (!p) return;
  const r = Math.max(4, 13 * p.s * 1.6);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(time * 1.5 + star.spin);
  ctx.fillStyle = '#ffd94a';
  ctx.strokeStyle = '#b8860b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFuelCan(ctx, w, h, horizonY, can, cam, time) {
  const dz = can.d - cam.d;
  if (dz < 12 || dz > 2400 || can.taken) return;
  const p = project(cam, dz, can.x * CONFIG.valleyHalfWidth - cam.x * CONFIG.valleyHalfWidth, can.alt - cam.alt, w, h, horizonY);
  if (!p) return;
  const s = Math.max(5, 15 * p.s * 1.6);
  const bob = Math.sin(time * 2 + can.d) * 2;
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.fillStyle = '#d23b2e';
  ctx.strokeStyle = '#7d1f16';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-s * 0.6, -s * 0.7, s * 1.2, s * 1.4, s * 0.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(9, s * 0.7)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('F', 0, s * 0.05);
  ctx.restore();
}

function drawBalloon(ctx, w, h, horizonY, b, cam, time) {
  const dz = b.d - cam.d;
  if (dz < 12 || dz > 2400 || b.hit) return;
  const bobAlt = b.alt + Math.sin(time * 0.7 + b.bob) * 4;
  const p = project(cam, dz, b.x * CONFIG.valleyHalfWidth - cam.x * CONFIG.valleyHalfWidth, bobAlt - cam.alt, w, h, horizonY);
  if (!p) return;
  const r = Math.max(5, b.radius * p.s * 1.9);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = b.hue;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.4, r, r * 1.15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, -r * 0.7, r * 0.3, r * 0.55, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5a4632';
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, r * 0.6);
  ctx.lineTo(-r * 0.25, r * 1.25);
  ctx.moveTo(r * 0.5, r * 0.6);
  ctx.lineTo(r * 0.25, r * 1.25);
  ctx.stroke();
  ctx.fillStyle = '#8a6b45';
  ctx.fillRect(-r * 0.28, r * 1.2, r * 0.56, r * 0.4);
  ctx.restore();
}

function drawBird(ctx, w, h, horizonY, b, cam) {
  if (b.hit) return;
  const dz = b.d - cam.d;
  if (dz < 12 || dz > 2000) return;
  const p = project(cam, dz, b.x * CONFIG.valleyHalfWidth - cam.x * CONFIG.valleyHalfWidth, b.alt - cam.alt, w, h, horizonY);
  if (!p) return;
  const s = Math.max(3, 7 * p.s * 1.8);
  const flap = (b.flap ?? 0) * s * 0.5;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.strokeStyle = '#2c2c34';
  ctx.lineWidth = Math.max(1.5, s * 0.18);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-s, -flap);
  ctx.quadraticCurveTo(-s * 0.4, s * 0.2, 0, 0);
  ctx.quadraticCurveTo(s * 0.4, s * 0.2, s, -flap);
  ctx.stroke();
  ctx.restore();
}

/** The Skylark, seen from behind and above, banking with the turn. */
function drawPlane(ctx, w, h, bank, pitch, throttle, time, speedKmh) {
  const px = w / 2;
  const py = h * 0.68;
  const u = Math.min(w, h) / 620; // size unit
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(bank * 0.38);

  // Speed lines when the throttle is open, on both sides of the plane.
  if (throttle > 0.4) {
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const yy = -84 * u + i * 44 * u + Math.sin(time * 30 + i * 2) * 4;
      const len = (30 + throttle * 60) * u;
      const x0 = (168 + (i % 2) * 42) * u;
      ctx.beginPath();
      ctx.moveTo(-x0 - len, yy);
      ctx.lineTo(-x0, yy);
      ctx.moveTo(x0, yy);
      ctx.lineTo(x0 + len, yy);
      ctx.stroke();
    }
  }

  // Main wings (cream with red tips).
  ctx.fillStyle = '#f3ead2';
  ctx.strokeStyle = '#a33b2a';
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.moveTo(-150 * u, 6 * u);
  ctx.quadraticCurveTo(-120 * u, -14 * u, -30 * u, -8 * u);
  ctx.lineTo(30 * u, -8 * u);
  ctx.quadraticCurveTo(120 * u, -14 * u, 150 * u, 6 * u);
  ctx.quadraticCurveTo(120 * u, 16 * u, 30 * u, 12 * u);
  ctx.lineTo(-30 * u, 12 * u);
  ctx.quadraticCurveTo(-120 * u, 16 * u, -150 * u, 6 * u);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Red wingtips.
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.moveTo(-150 * u, 6 * u);
  ctx.quadraticCurveTo(-120 * u, -14 * u, -102 * u, -12 * u);
  ctx.lineTo(-108 * u, 14 * u);
  ctx.quadraticCurveTo(-120 * u, 16 * u, -150 * u, 6 * u);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(150 * u, 6 * u);
  ctx.quadraticCurveTo(120 * u, -14 * u, 102 * u, -12 * u);
  ctx.lineTo(108 * u, 14 * u);
  ctx.quadraticCurveTo(120 * u, 16 * u, 150 * u, 6 * u);
  ctx.closePath();
  ctx.fill();

  // Tailplane.
  ctx.fillStyle = '#e8dcc0';
  ctx.strokeStyle = '#a33b2a';
  ctx.beginPath();
  ctx.moveTo(-58 * u, -52 * u);
  ctx.lineTo(58 * u, -52 * u);
  ctx.lineTo(40 * u, -38 * u);
  ctx.lineTo(-40 * u, -38 * u);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Vertical fin with a star.
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.moveTo(-14 * u, -40 * u);
  ctx.lineTo(0, -92 * u);
  ctx.lineTo(14 * u, -40 * u);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? 9 * u : 4 * u;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = Math.cos(a) * rad;
    const y = -62 * u + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  // Fuselage (seen from behind-above): tapered body, red cheatline.
  const body = ctx.createLinearGradient(0, -60 * u, 0, 30 * u);
  body.addColorStop(0, '#f7f1dd');
  body.addColorStop(1, '#d9cba6');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#8a2f22';
  ctx.beginPath();
  ctx.moveTo(0, -58 * u);
  ctx.quadraticCurveTo(26 * u, -40 * u, 24 * u, 0);
  ctx.quadraticCurveTo(22 * u, 26 * u, 0, 32 * u);
  ctx.quadraticCurveTo(-22 * u, 26 * u, -24 * u, 0);
  ctx.quadraticCurveTo(-26 * u, -40 * u, 0, -58 * u);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cheatline.
  ctx.strokeStyle = '#c0392b';
  ctx.lineWidth = 5 * u;
  ctx.beginPath();
  ctx.moveTo(-20 * u, 6 * u);
  ctx.quadraticCurveTo(0, 12 * u, 20 * u, 6 * u);
  ctx.stroke();
  // Canopy glint.
  ctx.fillStyle = 'rgba(120, 180, 220, 0.85)';
  ctx.beginPath();
  ctx.ellipse(0, -30 * u, 11 * u, 16 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  // Spinning prop blur at the nose (front edge, top of the body).
  const propA = 0.25 + 0.1 * Math.sin(time * 40);
  ctx.fillStyle = `rgba(200, 200, 210, ${propA})`;
  ctx.beginPath();
  ctx.ellipse(0, -52 * u, 30 * u, 5 * u, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Speed readout tag under the plane.
  ctx.save();
  ctx.font = `600 ${Math.max(11, 13 * u)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10, 20, 35, 0.55)';
  const label = `${Math.round(speedKmh)} km/h`;
  const tw = ctx.measureText(label).width;
  ctx.fillRect(px - tw / 2 - 8, py + 52 * u, tw + 16, 22 * u + 6);
  ctx.fillStyle = '#eaf6ff';
  ctx.fillText(label, px, py + 52 * u + 15 * u);
  ctx.restore();
}

/** Draw one frame of the world. `view` carries everything render needs. */
export function renderWorld(ctx, view) {
  const { w, h, world, cam, time, pitch, bank, throttle, speedKmh, nextRingIndex } = view;
  const horizonY = h * 0.42 + pitch * 70;

  drawSky(ctx, w, h, time, pitch);
  drawFarRidges(ctx, w, h, horizonY, cam.d, 0.03, CONFIG.farRidge, h * 0.1, 1.7);
  drawFarRidges(ctx, w, h, horizonY, cam.d, 0.09, CONFIG.midRidge, h * 0.07, 4.2);
  drawTerrain(ctx, w, h, horizonY, world, cam, time);
  drawClouds(ctx, w, h, horizonY, world, cam);

  // Depth-sorted drawables: far first.
  const items = [];
  for (const r of world.rings) items.push({ dz: r.d - cam.d, draw: () => drawRing(ctx, w, h, horizonY, r, cam, world.rings.indexOf(r) === nextRingIndex) });
  for (const s of world.stars) items.push({ dz: s.d - cam.d, draw: () => drawStar(ctx, w, h, horizonY, s, cam, time) });
  for (const c of world.fuelCans) items.push({ dz: c.d - cam.d, draw: () => drawFuelCan(ctx, w, h, horizonY, c, cam, time) });
  for (const b of world.balloons) items.push({ dz: b.d - cam.d, draw: () => drawBalloon(ctx, w, h, horizonY, b, cam, time) });
  for (const b of world.birds) items.push({ dz: b.d - cam.d, draw: () => drawBird(ctx, w, h, horizonY, b, cam) });
  items.sort((a, b) => b.dz - a.dz);
  for (const item of items) item.draw();

  drawPlane(ctx, w, h, bank, pitch, throttle, time, speedKmh);

  // Soft vignette so the HUD text stays readable at the edges.
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4, 12, 24, 0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}
