// Skylark Ridge Run — tuning constants. One job: every number the game
// balances on, in one place, so the feel can be tuned without touching logic.

export const CONFIG = {
  // World
  valleyHalfWidth: 260, // metres from centre line to the valley walls
  courseLength: 5200, // metres of flyable course per mission
  runwayStart: 0, // runway occupies d in [0, 520]
  runwayLength: 520,
  runwayHalfWidth: 16,
  minAltitude: 6, // metres above the valley floor
  maxAltitude: 420,

  // Plane
  baseSpeed: 46, // m/s at idle throttle
  maxSpeed: 118, // m/s at full throttle
  climbRate: 34, // m/s of vertical speed at full pitch
  bankRate: 1.9, // lateral m/s per unit bank input
  turnRate: 0.055, // heading degrees per second per unit bank at cruise
  fuelBurn: 0.55, // fuel units per second at full throttle
  fuelStart: 100,
  hullStart: 100,

  // Scoring
  ringScore: 250,
  ringPerfectBonus: 250, // passing through the inner third of a ring
  starScore: 150,
  fuelCanScore: 50,
  fuelCanRefill: 25,
  landingBonus: 1000,
  missionTimeBonusPerSecond: 12,
  balloonDamage: 25,
  birdDamage: 15,
  missedRingPenalty: 0, // a missed ring just scores nothing

  // Missions: rings, stars, balloons, birds, wind, cruise speed
  missions: [
    { name: 'Dawn Patrol', rings: 6, stars: 5, balloons: 2, birds: 2, wind: 0.15, cruise: 62 },
    { name: 'Ridge Runner', rings: 8, stars: 6, balloons: 4, birds: 4, wind: 0.35, cruise: 76 },
    { name: 'Storm Summit', rings: 10, stars: 7, balloons: 6, birds: 6, wind: 0.6, cruise: 90 },
  ],

  // Rendering
  focal: 430, // perspective focal length (pixels)
  meshRows: 15, // terrain depth slices
  meshCols: 22, // terrain columns across the valley
  meshStep: 150, // metres between terrain rows
  fogDistance: 2200, // metres at which terrain fades fully into sky

  // Colours (one palette, sky to valley floor)
  skyTop: '#2e6db4',
  skyMid: '#7db3e8',
  skyLow: '#cfe8f7',
  sun: '#ffd76a',
  farRidge: '#6f87b8',
  midRidge: '#4d6a4f',
  grassLow: '#5d8a4a',
  grassHigh: '#7fae5f',
  rock: '#8a7f74',
  snow: '#f2f6fa',
  river: '#3f8fd2',
  asphalt: '#3c4148',
};
