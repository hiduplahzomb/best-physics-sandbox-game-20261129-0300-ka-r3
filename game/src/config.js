// WRECKWRIGHT: Site 7 — 40m Tower vs 12T Ball & M6.2 Quake.
// Shared constants: one place for every number the physics, the builder
// and the renderer agree on, so the HUD, the scoring and the visuals can
// never contradict each other. Night-shift yard, free sandbox by default.
export const FIELD = { width: 1280, height: 800 };
export const GROUND_Y = 700;
// 1 metre = 14 px. The 40 m tower is 560 px tall: 70% of the viewport.
export const PX_PER_M = 14;
export const M = (metres) => metres * PX_PER_M;
export const PX_TO_M = (px) => px / PX_PER_M;

export const PAD = { x0: 400, x1: 900, y0: 688 }; // concrete foundation pad

// The tower crane stands right of the tower; its jib reaches left over the
// yard so the ball swings THROUGH the tower, not over it.
export const CRANE = {
  mastX: 1060, mastBaseY: GROUND_Y, jibY: 132, pivotX: 640, pivotY: 132,
  cableLength: 300, ballRadius: 34, ballTonnes: 12,
  // Parked ready-to-swing: pulled up-right, held by the release catch.
  // 57 deg of pull-back: the drop to the bottom of the arc is ~135 px
  // (~9.6 m), so the ball arrives at ~16-17 m/s — inside the 14-18 m/s
  // window the game is tuned around.
  parkAngle: -1.0, // radians from straight down, negative = to the left
};

export const PHYSICS = {
  gravity: 240,          // px / s^2 (~17 m/s^2 at 14 px/m: heavy arcade feel)
  damping: 0.999,
  substeps: 2,
  iterations: 6,
  steelBreakStrain: 0.11,
  timberBreakStrain: 0.06,
  glassBreakStrain: 0.02,  // glass shatters on a light knock
  cableBreakStrain: 0.15,
  anchorBreakStrain: 0.20, // anchor bolts hold until the quake rips them out
  // A 12 t ball dropped ~7.5 m reaches ~16 m/s; the impact speed window
  // the whole game is tuned around is 14-18 m/s.
  ballMass: 12,
  beamMass: 1,
  groundFriction: 0.82,
  restitution: 0.12,
};

export const TEST_SECONDS = 16;
export const QUAKE_SECONDS = 3.2;
export const QUAKE_MAGNITUDE = 6.2;

// The build catalogue: exactly six solid parts. No pistons, no pushers,
// no motor wheels — every part here is structural, and every one can break.
export const PARTS = {
  steel:  { key: '1', name: 'STEEL BEAM',  cost: 2, color: '#8fa3b8', dark: '#3c4a5a', breakStrain: PHYSICS.steelBreakStrain,  width: 9 },
  timber: { key: '2', name: 'TIMBER',      cost: 1, color: '#a97c4f', dark: '#6b4c2c', breakStrain: PHYSICS.timberBreakStrain, width: 8 },
  glass:  { key: '3', name: 'GLASS PANE',  cost: 1, color: '#8fd8f2', dark: '#3f8fb0', breakStrain: PHYSICS.glassBreakStrain,  width: 6 },
  cable:  { key: '4', name: 'STEEL CABLE', cost: 1, color: '#e8eef2', dark: '#8b98a5', breakStrain: PHYSICS.cableBreakStrain,  width: 2 },
  barrel: { key: '5', name: 'TNT BARREL',  cost: 3, color: '#d9382b', dark: '#7d1a12', breakStrain: 1, width: 0 },
  anchor: { key: '6', name: 'ANCHOR BOLT', cost: 1, color: '#e8b23a', dark: '#9a7414', breakStrain: PHYSICS.anchorBreakStrain, width: 0 },
};
export const PART_ORDER = ['steel', 'timber', 'glass', 'cable', 'barrel', 'anchor'];

// Night-shift palette: deep industrial navy/slate sky, warm lit windows,
// floodlight cones, metallic rim light, cyan glass, hazard-yellow ball.
// Nothing orange-brown, nothing golden-hour — the warm destruction colours
// only read because the background stays dark.
export const PALETTE = {
  skyTop: '#0b1324', skyMid: '#12203a', skyLow: '#1a2844',
  skylineFar: '#0e1930', skylineNear: '#0a1424',
  windowLit: '#ffd27a', windowDim: '#2c3f5e',
  ground: '#131b29', groundEdge: '#232f45', pad: '#2a3547', padEdge: '#46586f',
  flood: '#fff3c4', floodCone: 'rgba(255,243,196,0.10)',
  crane: '#1c2635', craneEdge: '#42566e', craneLight: '#7d94ad',
  dust: 'rgba(160,180,205,0.55)',
  hudBar: 'rgba(8,14,26,0.88)', hudLine: 'rgba(255,210,122,0.45)',
  text: '#eaf1fa', muted: '#93a5bd', amber: '#ffd27a', cyan: '#7fe0f2', danger: '#ff5d47',
  glass: 'rgba(127,224,242,0.50)', glassEdge: '#c8f2fc',
  barrel: '#d9382b', barrelDark: '#7d1a12', hazard: '#ffd21f',
  heat0: '#8fa3b8', heat1: '#ffd23d', heat2: '#ff8a2a', heat3: '#ff3d1e',
  smoke: 'rgba(38,44,54,0.55)',
};
