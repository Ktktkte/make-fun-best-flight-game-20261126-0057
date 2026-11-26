// Skylark Ridge Run — the game itself. One job: the state machine, the flight
// model, collisions, scoring and the HUD. Rendering lives in render.js, the
// world in world.js, input in input.js, sound in audio.js.

import { CONFIG } from './config.js';
import { clamp, lerp } from './random.js';
import { buildWorld, nextRing, ringsLeft, updateBirds, clampLateral } from './world.js';
import { renderWorld } from './render.js';
import { createInput } from './input.js';
import {
  ensureAudio,
  setEngine,
  ringSound,
  pickupSound,
  thudSound,
  crashSound,
  landingSound,
  toggleMute,
} from './audio.js';
import { applyShot } from './shots.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');

const input = createInput();
input.attach();

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') ?? 7) || 7;
const shot = params.get('shot');

const game = {
  state: 'title', // title | flying | mission | gliding | victory | crashed
  missionIndex: 0,
  world: buildWorld(0, seed),
  d: 60,
  x: 0,
  alt: 0,
  heading: 90,
  speed: 0,
  throttle: 0.55,
  pitch: 0,
  bank: 0,
  fuel: CONFIG.fuelStart,
  hull: CONFIG.hullStart,
  score: 0,
  missed: 0,
  perfects: 0,
  time: 0,
  missionTime: 0,
  shake: 0,
  message: '',
  messageUntil: 0,
  airborne: false,
  onGround: true,
  landedBonus: false,
  banner: '',
  bannerUntil: 0,
  endReason: 'crash', // 'crash' | 'fuel' — what put the Skylark down
};

function groundAt() {
  return game.world.terrainHeight(game.d, game.x);
}

function resetFlight(missionIndex) {
  game.missionIndex = missionIndex;
  game.world = buildWorld(missionIndex, seed);
  game.d = 60;
  game.x = 0;
  game.alt = groundAt() + 2;
  game.heading = 90;
  game.speed = 0;
  game.throttle = 0.55;
  game.pitch = 0;
  game.bank = 0;
  game.fuel = CONFIG.fuelStart;
  game.hull = Math.min(CONFIG.hullStart, game.hull + 30);
  game.missed = 0;
  game.perfects = 0;
  game.missionTime = 0;
  game.airborne = false;
  game.onGround = true;
  game.landedBonus = false;
  game.landPromptShown = false;
  game.state = 'flying';
  showBanner(`${game.world.mission.name} — fly the rings, then land!`, 4);
  updateOverlays();
}

function showBanner(text, seconds) {
  game.banner = text;
  game.bannerUntil = game.time + seconds;
  const el = $('banner');
  el.textContent = text;
  el.classList.remove('hidden');
}

function hideBanner() {
  $('banner').classList.add('hidden');
}

function updateOverlays() {
  const title = $('title-screen');
  const end = $('end-screen');
  title.classList.toggle('hidden', game.state !== 'title');
  if (game.state === 'victory' || game.state === 'crashed') {
    end.classList.remove('hidden');
    $('end-title').textContent =
      game.state === 'victory' ? '🏆 All sorties complete!' : game.endReason === 'fuel' ? '⛽ Out of fuel!' : '💥 You crashed!';
    $('end-sub').textContent =
      game.state === 'victory'
        ? `Final score ${Math.round(game.score)} — ${game.perfects} perfect rings. The valley is yours, pilot.`
        : game.endReason === 'fuel'
          ? `Score ${Math.round(game.score)} — she glided as far as she could. Watch the fuel gauge next time.`
          : `Score ${Math.round(game.score)} — the Skylark is in the shop, but the valley will wait.`;
    $('end-score').textContent = `Score ${Math.round(game.score)}`;
  } else {
    end.classList.add('hidden');
  }
}

function startGame() {
  ensureAudio();
  game.score = 0;
  game.hull = CONFIG.hullStart;
  resetFlight(0);
}

function endMission(landed) {
  const timeBonus = Math.max(0, Math.round(180 - game.missionTime) * CONFIG.missionTimeBonusPerSecond);
  let bonus = timeBonus;
  if (landed) bonus += CONFIG.landingBonus;
  game.score += bonus;
  if (landed) landingSound();
  const next = game.missionIndex + 1;
  if (next >= CONFIG.missions.length) {
    game.state = 'victory';
    showBanner(`All sorties complete! +${bonus} bonus`, 5);
  } else {
    game.state = 'mission';
    showBanner(
      `${game.world.mission.name} complete! +${bonus} bonus — ${landed ? 'smooth landing!' : 'flew on past the strip.'}`,
      5,
    );
    setTimeout(() => {
      if (game.state === 'mission') resetFlight(next);
    }, 3200);
  }
  updateOverlays();
}

function crash(reason, kind = 'crash') {
  if (game.state === 'crashed' || game.state === 'victory') return;
  game.state = 'crashed';
  game.endReason = kind;
  game.shake = 14;
  crashSound();
  setEngine(0, 0, false);
  showBanner(reason, 4);
  updateOverlays();
}

function updateFlight(dt) {
  const c = input.poll();
  const world = game.world;
  const mission = world.mission;

  // Throttle: cruise plus/minus keys, boost on pointer hold or Space.
  const boost = input.state.boost || input.keys.has(' ');
  let throttleTarget = 0.55 + c.throttle * 0.45;
  if (boost) throttleTarget = 1;
  if (game.fuel <= 0) throttleTarget = 0;
  game.throttle = lerp(game.throttle, throttleTarget, dt * 1.5);

  const targetSpeed = CONFIG.baseSpeed + game.throttle * (CONFIG.maxSpeed - CONFIG.baseSpeed);
  game.speed = lerp(game.speed, targetSpeed, dt * 0.55);

  // Smooth the stick.
  game.pitch = lerp(game.pitch, c.pitch, dt * 4);
  game.bank = lerp(game.bank, c.bank, dt * 4);

  // Wind gusts push the plane sideways and bob it.
  const gust = Math.sin(game.time * 0.6 + 1.7) * world.wind;
  game.x = clampLateral(game.x + (game.bank * 0.26 * (game.speed / 60) + gust * 0.06) * dt);
  game.heading = (game.heading + game.bank * CONFIG.turnRate * game.speed * dt + 360) % 360;

  const ground = groundAt();
  if (game.onGround) {
    game.alt = ground + 2;
    game.d += game.speed * dt;
    if (game.speed > 48 && game.pitch > 0.25) {
      game.airborne = true;
      game.onGround = false;
      // Hop clear of the crash margin (ground + 2): lifting off at ground + 2
      // would trip the terrain check on the very next frame.
      game.alt = ground + 6;
      showBanner('Airborne! Follow the amber rings.', 3);
    }
    // Rolling off the end of the start runway without lifting off is a crash.
    if (game.d > CONFIG.runwayStart + CONFIG.runwayLength + 120 && !game.airborne) {
      crash('You ran off the end of the runway!');
      return;
    }
  } else {
    // Vertical speed from pitch, stronger at speed; wind bob on top.
    const vs = game.pitch * CONFIG.climbRate * (0.5 + (game.speed / CONFIG.maxSpeed) * 0.7);
    game.alt += (vs + Math.sin(game.time * 0.9) * world.wind * 3) * dt;
    game.alt = clamp(game.alt, CONFIG.minAltitude, CONFIG.maxAltitude);
    game.d += game.speed * dt;

    // Terrain collision.
    if (game.alt <= ground + 2) {
      const onStrip =
        (game.d >= CONFIG.runwayStart && game.d <= CONFIG.runwayStart + CONFIG.runwayLength) ||
        (game.d >= world.landing.d0 && game.d <= world.landing.d1);
      if (onStrip && game.speed < 72 && Math.abs(vs) < 14) {
        // Touchdown.
        game.onGround = true;
        game.airborne = false;
        game.alt = ground + 2;
        if (game.d >= world.landing.d0) {
          game.landedBonus = true;
          showBanner('🛬 Wheels down — beautiful landing!', 3);
        }
      } else {
        crash('Terrain! You flew into the ridge.');
        return;
      }
    }
  }

  // Fuel burn; empty tank means a glide to the ground.
  game.fuel = Math.max(0, game.fuel - (0.22 + game.throttle * 0.5) * dt);
  if (game.fuel <= 0 && game.airborne) {
    game.state = 'gliding';
    showBanner('Fuel empty — gliding down…', 3);
  }

  // Rings: crossing a ring's distance decides hit or miss.
  const prevD = game.d - game.speed * dt;
  for (const ring of world.rings) {
    if (ring.passed || ring.d < prevD || ring.d > game.d) continue;
    ring.passed = true;
    const dx = (ring.x - game.x) * CONFIG.valleyHalfWidth;
    const dy = ring.alt - game.alt;
    const dist = Math.hypot(dx, dy);
    if (dist <= ring.radius) {
      const perfect = dist <= ring.radius / 3;
      ring.perfect = perfect;
      game.score += CONFIG.ringScore + (perfect ? CONFIG.ringPerfectBonus : 0);
      if (perfect) game.perfects++;
      ringSound(perfect);
      showBanner(perfect ? `🎯 PERFECT ring! +${CONFIG.ringScore + CONFIG.ringPerfectBonus}` : `Ring! +${CONFIG.ringScore}`, 1.6);
    } else {
      game.missed++;
      showBanner(`Missed a ring — ${ringsLeft(world)} left`, 1.6);
    }
  }

  // Stars and fuel cans.
  for (const star of world.stars) {
    if (star.taken) continue;
    const dz = star.d - game.d;
    if (Math.abs(dz) > 20) continue;
    const dist = Math.hypot((star.x - game.x) * CONFIG.valleyHalfWidth, star.alt - game.alt);
    if (dist < 24) {
      star.taken = true;
      game.score += CONFIG.starScore;
      pickupSound();
      showBanner(`⭐ Star! +${CONFIG.starScore}`, 1.4);
    }
  }
  for (const can of world.fuelCans) {
    if (can.taken) continue;
    const dz = can.d - game.d;
    if (Math.abs(dz) > 22) continue;
    const dist = Math.hypot((can.x - game.x) * CONFIG.valleyHalfWidth, can.alt - game.alt);
    if (dist < 26) {
      can.taken = true;
      game.fuel = Math.min(100, game.fuel + CONFIG.fuelCanRefill);
      game.score += CONFIG.fuelCanScore;
      pickupSound();
      showBanner(`⛽ Fuel +${CONFIG.fuelCanRefill}!`, 1.4);
    }
  }

  // Hazards.
  for (const b of world.balloons) {
    if (b.hit) continue;
    const dz = b.d - game.d;
    if (Math.abs(dz) > 18) continue;
    const dist = Math.hypot((b.x - game.x) * CONFIG.valleyHalfWidth, b.alt - game.alt);
    if (dist < 22) {
      b.hit = true;
      game.hull -= CONFIG.balloonDamage;
      game.shake = 10;
      thudSound();
      showBanner(`🎈 Balloon! Hull -${CONFIG.balloonDamage}`, 1.8);
    }
  }
  for (const b of world.birds) {
    if (b.hit) continue;
    const dz = b.d - game.d;
    if (Math.abs(dz) > 14) continue;
    const dist = Math.hypot((b.x - game.x) * CONFIG.valleyHalfWidth, b.alt - game.alt);
    if (dist < 14) {
      b.hit = true;
      game.hull -= CONFIG.birdDamage;
      game.shake = 8;
      thudSound();
      showBanner(`🐦 Bird strike! Hull -${CONFIG.birdDamage}`, 1.8);
    }
  }
  if (game.hull <= 0) {
    crash('The Skylark took too much damage and came apart.');
    return;
  }

  // Mission end: all rings decided and the landing strip is near or passed.
  const allRingsDone = world.rings.every((r) => r.passed);
  if (allRingsDone && game.d > world.landing.d0 - 100 && !game.landPromptShown) {
    game.landPromptShown = true;
    showBanner('All rings done — land on the strip ahead for +1000!', 4);
  }
  if (allRingsDone && game.landedBonus) {
    endMission(true);
    return;
  }
  if (allRingsDone && game.d > world.landing.d1 + 500) {
    endMission(false);
    return;
  }

  // Next-ring pointer is part of the HUD; nothing else to do here.
  setEngine(game.throttle, game.speed, true);
}

function updateTitle(dt) {
  // Attract mode: the Skylark cruises the valley on her own.
  game.d += 26 * dt;
  if (game.d > game.world.courseLength) game.d = 60;
  game.x = Math.sin(game.time * 0.14) * 0.45;
  const ground = groundAt();
  game.alt = ground + 95 + Math.sin(game.time * 0.3) * 18;
  game.bank = Math.cos(game.time * 0.14) * 0.45;
  game.pitch = Math.sin(game.time * 0.3) * 0.15;
  game.speed = 52;
  game.throttle = 0.4;
  setEngine(0.4, 52, false);
}

function updateHud() {
  const speedKmh = Math.round(game.speed * 3.6);
  $('hud-alt').textContent = `${Math.round(game.alt)} m`;
  $('hud-spd').textContent = `${speedKmh}`;
  $('hud-hdg').textContent = String(Math.round(game.heading)).padStart(3, '0') + '°';
  $('hud-fuel').style.width = `${clamp(game.fuel, 0, 100)}%`;
  $('hud-fuel').classList.toggle('low', game.fuel < 25);
  $('hud-hull').style.width = `${clamp(game.hull, 0, 100)}%`;
  $('hud-hull').classList.toggle('low', game.hull < 30);
  $('hud-score').textContent = String(Math.round(game.score));
  $('hud-mission').textContent = `${game.missionIndex + 1}/3 · ${game.world.mission.name}`;
  $('hud-rings').textContent = `${game.world.rings.length - ringsLeft(game.world)}/${game.world.rings.length} rings`;
  const windArrow = game.world.wind > 0.4 ? '💨💨' : game.world.wind > 0.2 ? '💨' : '·';
  $('hud-wind').textContent = `${windArrow} wind ${Math.round(game.world.wind * 100)}%`;
  const nr = nextRing(game.world);
  const nextEl = $('hud-next');
  if (nr && game.state === 'flying') {
    const dist = Math.max(0, Math.round(nr.d - game.d));
    nextEl.textContent = `Next ring ${dist} m · ${Math.round(nr.alt)} m`;
    nextEl.classList.remove('hidden');
  } else if (game.state === 'flying') {
    nextEl.textContent = 'All rings done — land on the strip!';
    nextEl.classList.remove('hidden');
  } else {
    nextEl.textContent = '';
    nextEl.classList.add('hidden');
  }
  if (game.banner && game.time > game.bannerUntil) {
    game.banner = '';
    hideBanner();
  }
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(320, Math.round(rect.width * scale));
  canvas.height = Math.max(240, Math.round(rect.height * scale));
}

window.addEventListener('resize', resize);
resize();

let last = performance.now();
let paused = false;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.time += dt;
  if (game.state === 'flying') game.missionTime += dt;
  game.shake = Math.max(0, game.shake - dt * 22);
  updateBirds(game.world, game.time);

  if (!paused) {
    if (game.state === 'title') updateTitle(dt);
    else if (game.state === 'flying') updateFlight(dt);
    else if (game.state === 'gliding') {
      // Glide: speed bleeds off, the nose drops, terrain decides the rest.
      game.speed = Math.max(18, game.speed - 12 * dt);
      game.alt = Math.max(CONFIG.minAltitude, game.alt - 9 * dt);
      game.d += game.speed * dt;
      if (game.alt <= groundAt() + 2) crash('Out of fuel — she came down in the valley.', 'fuel');
    }
  }

  // Draw.
  const w = canvas.width;
  const h = canvas.height;
  ctx.save();
  if (game.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }
  const nextIndex = game.world.rings.findIndex((r) => !r.passed);
  renderWorld(ctx, {
    w,
    h,
    world: game.world,
    cam: { d: game.d, x: game.x, alt: game.alt },
    time: game.time,
    pitch: game.pitch,
    bank: game.bank,
    throttle: game.throttle,
    speedKmh: game.speed * 3.6,
    nextRingIndex: nextIndex,
  });
  ctx.restore();

  updateHud();
  requestAnimationFrame(frame);
}

// Keys that start, restart or pause the game.
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'enter' || key === ' ') {
    ensureAudio();
    if (game.state === 'title' || game.state === 'victory' || game.state === 'crashed') {
      startGame();
    }
  }
  if (key === 'r' && game.state !== 'title') startGame();
  if (key === 'p') paused = !paused;
  if (key === 'm') {
    const muted = toggleMute();
    showBanner(muted ? '🔇 Sound off' : '🔊 Sound on', 1.5);
  }
});
$('title-screen').addEventListener('click', () => {
  ensureAudio();
  startGame();
});
$('restart-btn').addEventListener('click', () => startGame());

// Screenshot mode (?shot=start|play|play2|end): a fixed, flattering state.
if (shot) {
  applyShot(shot, game, { startGame, resetFlight, showBanner, updateOverlays });
  updateOverlays();
}

updateOverlays();
requestAnimationFrame(frame);
