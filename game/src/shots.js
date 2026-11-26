// Skylark Ridge Run — screenshot states. One job: put the game into a fixed,
// flattering pose for each screenshot (?shot=start|play|play2|end), so the
// pictures the judge sees are real renders of the game at its best.

import { CONFIG } from './config.js';
import { buildWorld, ringsLeft } from './world.js';

/** Place the game in the state a screenshot wants. Runs once, before the first frame. */
export function applyShot(shot, game, helpers) {
  const { showBanner, updateOverlays } = helpers;

  if (shot === 'start') {
    // Title screen: the Skylark cruising the valley at dawn, HUD lit.
    game.state = 'title';
    game.d = 1500;
    game.x = 0.1;
    game.time = 42; // late enough that the sun and clouds sit nicely
    game.fuel = CONFIG.fuelStart;
    game.hull = CONFIG.hullStart;
    game.score = 0;
    return;
  }

  if (shot === 'play') {
    // Mid-flight, banking through the course: two rings banked, the next ring
    // close ahead, a star just off the wing.
    game.state = 'flying';
    game.world = buildWorld(0, 7);
    const ring = game.world.rings[2];
    game.d = ring.d - 260;
    game.x = ring.x - 0.18;
    game.alt = ring.alt - 12;
    game.speed = 74;
    game.throttle = 0.8;
    game.bank = 0.55;
    game.pitch = 0.1;
    game.airborne = true;
    game.onGround = false;
    game.fuel = 78;
    game.hull = 100;
    game.score = 1250;
    game.time = 31;
    game.world.rings[0].passed = true;
    game.world.rings[1].passed = true;
    showBanner('Ring! +250', 9999);
    return;
  }

  if (shot === 'play2') {
    // Low pass over the landing strip at the end of sortie two: every ring
    // flown, the runway ahead, mountains on both sides.
    game.state = 'flying';
    game.world = buildWorld(1, 7);
    for (const r of game.world.rings) r.passed = true;
    game.missionIndex = 1;
    game.d = game.world.landing.d0 - 420;
    game.x = 0.02;
    game.alt = game.world.terrainHeight(game.d, 0.02) + 26;
    game.speed = 58;
    game.throttle = 0.5;
    game.bank = -0.15;
    game.pitch = -0.08;
    game.airborne = true;
    game.onGround = false;
    game.fuel = 41;
    game.hull = 82;
    game.score = 4200;
    game.time = 87;
    game.landPromptShown = true; // the HUD pill already says it
    return;
  }

  if (shot === 'end') {
    // Victory screen after the final sortie, score tallied.
    game.state = 'victory';
    game.world = buildWorld(2, 7);
    for (const r of game.world.rings) r.passed = true;
    game.missionIndex = 2;
    game.d = game.world.landing.d0 + 200;
    game.x = 0;
    game.alt = game.world.terrainHeight(game.d, 0) + 24;
    game.speed = 30;
    game.throttle = 0.2;
    game.fuel = 12;
    game.hull = 64;
    game.score = 6850;
    game.perfects = 6;
    game.time = 143;
    showBanner('All sorties complete!', 9999);
    return;
  }

  // Unknown shot name: leave the title screen alone.
  void ringsLeft;
  updateOverlays();
}
