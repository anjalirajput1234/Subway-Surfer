export type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'CRASHING' | 'GAME_OVER';

export type Lane = -1 | 0 | 1;

export type ObstacleKind =
  | 'LOW_BARRIER'
  | 'HIGH_BARRIER'
  | 'PARKED_TRAIN'
  | 'MOVING_TRAIN'
  | 'RAMP_TRAIN';

export type TrainPalette = 'cobalt' | 'crimson' | 'emerald' | 'amber';

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  lane: Lane;
  zStart: number; // Front edge closest to camera
  zEnd: number;   // Back edge farthest from camera
  rampLength?: number; // For RAMP_TRAIN: ramp spans [zStart, zStart + rampLength]
  extraSpeed: number;  // 0 for static, > 0 for oncoming moving trains
  palette: TrainPalette;
  stumbled?: boolean;
  nearMissed?: boolean;
}

export interface Coin {
  id: number;
  lane: Lane;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  collectTimer: number;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface FloatingPop {
  id: number;
  text: string;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface RunnerState {
  targetLane: Lane;
  visualX: number;      // Smooth lateral world x
  laneVelocity: number;
  y: number;            // Vertical height above ground
  vy: number;           // Vertical velocity
  groundY: number;      // Current supporting surface height (0 or TRAIN_HEIGHT)
  isJumping: boolean;
  isRolling: boolean;
  rollTimer: number;
  tilt: number;         // Visual banking angle during lane changes
  stridePhase: number;
  stumbleTimer: number; // Remaining stumble recovery window
  crashTimer: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  coins: number;
  distance: number;
  speedMultiplier: number;
  stumbleActive: boolean;
  isNewBest: boolean;
  crashReason: string;
}
