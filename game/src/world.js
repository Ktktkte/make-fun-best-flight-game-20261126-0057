// Skylark Ridge Run — the world. One job: the valley, the course and everything
// in it (terrain height, rings, stars, fuel cans, balloons, birds, runway,
// clouds), all generated from one seed so every flight is the same valley.

import { CONFIG } from './config.js';
import { clamp, makeRng } from './random.js';

/** Build one mission's world from a seed. */
export function buildWorld(missionIndex, seed) {
  const mission = CONFIG.missions[missionIndex];
  const rng = makeRng(seed * 1000 + missionIndex * 77 + 13);

  // Ridge phases: the valley's long rolling profile.
  const p1 = rng.range(0, Math.PI * 2);
  const p2 = rng.range(0, Math.PI * 2);
  const p3 = rng.range(0, Math.PI * 2);
  const p4 = rng.range(0, Math.PI * 2);

  /** Terrain height (metres) at forward distance d and lateral x (-1..1). */
  function terrainHeight(d, x) {
    const ax = Math.abs(x);
    // Valley floor near the centre line, steep walls at the edges.
    const bowl = 12 + 210 * Math.pow(ax, 2.4);
    // Long rolling undulation along the course, stronger near the walls.
    const roll =
      26 * Math.sin(d * 0.0031 + p1) * (0.25 + ax) +
      17 * Math.sin(d * 0.0087 + p2) * (0.3 + ax) +
      9 * Math.sin(d * 0.021 + p3 + x * 2.2) * ax;
    // A couple of tall peaks looming over the mid-course.
    const peak1 = 150 * Math.exp(-Math.pow((d - 2600) / 420, 2)) * Math.pow(ax, 1.5);
    const peak2 = 120 * Math.exp(-Math.pow((d - 4100) / 360, 2)) * Math.pow(ax, 1.5);
    return Math.max(4, bowl + roll + peak1 + peak2);
  }

  /** The river's lateral position (in -1..1) at distance d. */
  function riverX(d) {
    return -0.52 + 0.16 * Math.sin(d * 0.0016 + p4);
  }

  const courseEnd = CONFIG.courseLength;
  const rings = [];
  const ringGap = (courseEnd - 1400) / mission.rings;
  for (let i = 0; i < mission.rings; i++) {
    const d = 900 + i * ringGap + rng.range(-90, 90);
    const x = rng.range(-0.62, 0.62);
    // Rings float comfortably above the terrain at their spot.
    const floor = terrainHeight(d, x);
    const alt = floor + rng.range(70, 170);
    rings.push({
      d,
      x,
      alt: Math.min(alt, CONFIG.maxAltitude - 20),
      radius: 26,
      passed: false,
      perfect: false,
    });
  }

  const stars = [];
  for (let i = 0; i < mission.stars; i++) {
    const d = rng.range(800, courseEnd - 300);
    const x = rng.range(-0.7, 0.7);
    stars.push({ d, x, alt: terrainHeight(d, x) + rng.range(60, 190), taken: false, spin: rng.range(0, 6) });
  }

  const fuelCans = [];
  for (let i = 0; i < 2; i++) {
    const d = rng.range(1500, courseEnd - 600) + i * 1400;
    const x = rng.range(-0.5, 0.5);
    fuelCans.push({ d, x, alt: terrainHeight(d, x) + rng.range(70, 130), taken: false });
  }

  const balloons = [];
  for (let i = 0; i < mission.balloons; i++) {
    const d = rng.range(1200, courseEnd - 400);
    const x = rng.range(-0.75, 0.75);
    balloons.push({
      d,
      x,
      alt: terrainHeight(d, x) + rng.range(90, 200),
      radius: 14,
      hue: rng.pick(['#e4572e', '#f2a541', '#5b8def', '#c65d9b', '#e8c832']),
      bob: rng.range(0, 6),
      hit: false,
    });
  }

  const birds = [];
  for (let i = 0; i < mission.birds; i++) {
    birds.push({
      d0: rng.range(1000, courseEnd - 400),
      x0: rng.range(-0.8, 0.8),
      alt: rng.range(90, 240),
      speed: rng.range(6, 14),
      dir: rng.pick([-1, 1]),
      phase: rng.range(0, 6),
      hit: false,
    });
  }

  const clouds = [];
  for (let i = 0; i < 26; i++) {
    clouds.push({
      d: rng.range(0, courseEnd + 1500),
      x: rng.range(-1.4, 1.4),
      alt: rng.range(280, 420),
      r: rng.range(26, 70),
    });
  }

  // The landing strip at the end of the course: flat, on the valley floor.
  const landing = { d0: courseEnd + 250, d1: courseEnd + 250 + CONFIG.runwayLength };

  return {
    mission,
    missionIndex,
    terrainHeight,
    riverX,
    rings,
    stars,
    fuelCans,
    balloons,
    birds,
    clouds,
    landing,
    courseEnd,
    wind: mission.wind,
  };
}

/** The next ring the pilot has not passed yet, or null. */
export function nextRing(world) {
  return world.rings.find((r) => !r.passed) ?? null;
}

/** How many rings remain. */
export function ringsLeft(world) {
  return world.rings.filter((r) => !r.passed).length;
}

/** Move the birds along their patrol paths (time in seconds). */
export function updateBirds(world, time) {
  for (const b of world.birds) {
    const span = 320;
    b.x = b.x0 + b.dir * Math.sin(time * 0.11 + b.phase) * 0.35;
    b.d = b.d0 + Math.sin(time * 0.07 + b.phase) * span * 0.2;
    b.flap = Math.sin(time * 9 + b.phase);
  }
}

/** Clamp a lateral position into the flyable valley. */
export function clampLateral(x) {
  return clamp(x, -1.05, 1.05);
}
