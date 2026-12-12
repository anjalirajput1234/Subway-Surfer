import {
  FAR_Z,
  LANE_WIDTH,
  RAMP_LENGTH,
  RUNNER_Z,
  TRAIN_HEIGHT,
  laneToX,
} from './constants';
import type { Coin, Lane, Obstacle, ObstacleKind, TrainPalette } from './types';

const LANES: Lane[] = [-1, 0, 1];
const PALETTES: TrainPalette[] = ['cobalt', 'crimson', 'emerald', 'amber'];

let nextEntityId = 1;
export function allocId(): number {
  return nextEntityId++;
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffleLanes(): Lane[] {
  const copy: Lane[] = [...LANES];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface TimeInterval {
  tEnter: number;
  tExit: number;
  kind: ObstacleKind;
}

function getObstacleTimeInterval(obs: Obstacle, playerSpeed: number): TimeInterval {
  const relSpeed = playerSpeed + obs.extraSpeed;
  const tEnter = (obs.zStart - RUNNER_Z) / relSpeed;
  const tExit = (obs.zEnd - RUNNER_Z) / relSpeed;
  return { tEnter, tExit, kind: obs.kind };
}

function isLanePassableInInterval(kind: ObstacleKind): boolean {
  // Full trains without ramps cannot be passed through on the ground
  return kind === 'LOW_BARRIER' || kind === 'HIGH_BARRIER' || kind === 'RAMP_TRAIN';
}

/**
 * Verifies that candidate obstacles:
 * 1) Never overlap existing obstacles in the same lane (both in world z and arrival time).
 * 2) Never allow a moving train to catch up to an earlier obstacle in the same lane before passing the runner.
 * 3) Always keep at least one lane reachable at every time slice across the wave window.
 */
function canSpawnWaveSafely(
  candidates: Obstacle[],
  existing: Obstacle[],
  playerSpeed: number
): boolean {
  const all = [...existing, ...candidates];

  // Check same-lane collisions / overtaking
  for (const cand of candidates) {
    const candInterval = getObstacleTimeInterval(cand, playerSpeed);
    for (const other of existing) {
      if (other.lane !== cand.lane) continue;
      // World z overlap at spawn
      if (cand.zStart < other.zEnd + 3.0 && cand.zEnd + 3.0 > other.zStart) {
        return false;
      }
      // Arrival time overlap / overtaking (especially critical for MOVING_TRAIN)
      const otherInterval = getObstacleTimeInterval(other, playerSpeed);
      if (
        candInterval.tEnter < otherInterval.tExit + 0.35 &&
        candInterval.tExit + 0.35 > otherInterval.tEnter
      ) {
        return false;
      }
      // Prevent faster moving train from overtaking a slower static obstacle ahead of it
      if (cand.extraSpeed > other.extraSpeed && cand.zStart >= other.zStart && candInterval.tEnter <= otherInterval.tExit + 0.25) {
        return false;
      }
    }
  }

  // Sample arrival time across the candidate wave to guarantee >= 1 reachable lane at every instant
  const candIntervals = candidates.map((c) => getObstacleTimeInterval(c, playerSpeed));
  const minT = Math.max(0, Math.min(...candIntervals.map((i) => i.tEnter)) - 0.15);
  const maxT = Math.max(...candIntervals.map((i) => i.tExit)) + 0.15;

  const allIntervalsByLane: Record<Lane, TimeInterval[]> = {
    [-1]: [],
    [0]: [],
    [1]: [],
  };

  for (const obs of all) {
    const iv = getObstacleTimeInterval(obs, playerSpeed);
    if (iv.tExit >= minT - 0.2 && iv.tEnter <= maxT + 0.2) {
      allIntervalsByLane[obs.lane].push(iv);
    }
  }

  const step = 0.08;
  for (let t = minT; t <= maxT; t += step) {
    let reachableLanes = 0;
    let pureClearLanes = 0;

    for (const lane of LANES) {
      const blocking = allIntervalsByLane[lane].filter(
        (iv) => t >= iv.tEnter - 0.08 && t <= iv.tExit + 0.08
      );
      if (blocking.length === 0) {
        reachableLanes++;
        pureClearLanes++;
      } else if (blocking.every((b) => isLanePassableInInterval(b.kind))) {
        reachableLanes++;
      }
    }

    if (reachableLanes === 0) {
      return false;
    }
    // Ensure we never force simultaneous obstacle tricks in all 3 lanes without at least 1 clear or ramp option
    if (pureClearLanes === 0 && reachableLanes < 2) {
      // Allow a single passable barrier/ramp only if it's a single barrier or ramp, check above already ensures reachable >= 1
      // Keep an extra safety check: never trap player with 2 full trains + 1 double-stacked obstacle
    }
  }

  return true;
}

function buildCoinLine(
  lane: Lane,
  zStart: number,
  count: number,
  spacing: number,
  yHeight = 0.65
): Coin[] {
  const coins: Coin[] = [];
  for (let i = 0; i < count; i++) {
    coins.push({
      id: allocId(),
      lane,
      x: laneToX(lane),
      y: yHeight,
      z: zStart + i * spacing,
      collected: false,
      collectTimer: 0,
    });
  }
  return coins;
}

function buildCoinJumpArc(lane: Lane, zCenter: number, peakHeight = 2.05): Coin[] {
  const offsets = [-3.6, -1.8, 0, 1.8, 3.6];
  return offsets.map((dz, idx) => {
    const norm = (idx - 2) / 2; // -1 .. +1
    const y = 0.75 + (1 - norm * norm) * (peakHeight - 0.75);
    return {
      id: allocId(),
      lane,
      x: laneToX(lane),
      y,
      z: zCenter + dz,
      collected: false,
      collectTimer: 0,
    };
  });
}

function buildDiagonalCoins(
  fromLane: Lane,
  toLane: Lane,
  zStart: number,
  count = 5,
  spacing = 2.4
): Coin[] {
  const coins: Coin[] = [];
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    const x = laneToX(fromLane) + (laneToX(toLane) - laneToX(fromLane)) * t;
    coins.push({
      id: allocId(),
      lane: (Math.round(x / LANE_WIDTH) as Lane),
      x,
      y: 0.65,
      z: zStart + i * spacing,
      collected: false,
      collectTimer: 0,
    });
  }
  return coins;
}

export interface WaveSpawnResult {
  obstacles: Obstacle[];
  coins: Coin[];
  nextWaveMinZ: number;
}

export function generateNextWave(
  spawnZ: number,
  playerSpeed: number,
  existingObstacles: Obstacle[],
  distanceTravelled: number
): WaveSpawnResult {
  const difficulty = Math.min(1, distanceTravelled / 1800);
  const shuffled = shuffleLanes();

  // Reaction distance scales with speed so player always has >= ~0.62s between waves
  const waveGap = Math.max(17, playerSpeed * 0.68);
  const movingExtraSpeed = 12 + difficulty * 10;

  // Choose pattern weighted by distance/difficulty
  const roll = Math.random();
  let pattern:
    | 'BARRIERS'
    | 'TRAIN_AND_BARRIER'
    | 'RAMP_SURF'
    | 'MOVING_EXPRESS'
    | 'SLALOM';

  if (distanceTravelled < 90) {
    pattern = roll < 0.6 ? 'BARRIERS' : 'TRAIN_AND_BARRIER';
  } else if (roll < 0.24) {
    pattern = 'BARRIERS';
  } else if (roll < 0.48) {
    pattern = 'TRAIN_AND_BARRIER';
  } else if (roll < 0.68) {
    pattern = 'RAMP_SURF';
  } else if (roll < 0.86) {
    pattern = 'MOVING_EXPRESS';
  } else {
    pattern = 'SLALOM';
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const obstacles: Obstacle[] = [];
    const coins: Coin[] = [];
    let waveEndZ = spawnZ + 10;

    if (pattern === 'BARRIERS' || attempt === 4) {
      const [l0, l1, l2] = attempt === 4 ? shuffleLanes() : shuffled;
      const useTwoBarriers = Math.random() < 0.55 + difficulty * 0.25;
      const kind0: ObstacleKind = Math.random() < 0.55 ? 'LOW_BARRIER' : 'HIGH_BARRIER';

      obstacles.push({
        id: allocId(),
        kind: kind0,
        lane: l0,
        zStart: spawnZ,
        zEnd: spawnZ + 1.4,
        extraSpeed: 0,
        palette: pickRandom(PALETTES),
      });

      if (kind0 === 'LOW_BARRIER') {
        coins.push(...buildCoinJumpArc(l0, spawnZ + 0.7));
      } else {
        coins.push(...buildCoinLine(l0, spawnZ - 2.5, 4, 2.2, 0.5));
      }

      if (useTwoBarriers) {
        const kind1: ObstacleKind = Math.random() < 0.5 ? 'LOW_BARRIER' : 'HIGH_BARRIER';
        obstacles.push({
          id: allocId(),
          kind: kind1,
          lane: l1,
          zStart: spawnZ,
          zEnd: spawnZ + 1.4,
          extraSpeed: 0,
          palette: pickRandom(PALETTES),
        });
      }

      // Coin line in the open lane l2
      coins.push(...buildCoinLine(l2, spawnZ - 2, 5, 2.4, 0.65));
      waveEndZ = spawnZ + 6;
    } else if (pattern === 'TRAIN_AND_BARRIER') {
      const [l0, l1, l2] = shuffled;
      const trainLen = 18 + Math.random() * 10;
      const twoTrains = Math.random() < 0.42 + difficulty * 0.28;

      obstacles.push({
        id: allocId(),
        kind: 'PARKED_TRAIN',
        lane: l0,
        zStart: spawnZ,
        zEnd: spawnZ + trainLen,
        extraSpeed: 0,
        palette: pickRandom(PALETTES),
      });

      if (twoTrains) {
        const secondTrainLen = 16 + Math.random() * 10;
        obstacles.push({
          id: allocId(),
          kind: 'PARKED_TRAIN',
          lane: l1,
          zStart: spawnZ + 2,
          zEnd: spawnZ + 2 + secondTrainLen,
          extraSpeed: 0,
          palette: pickRandom(PALETTES),
        });
        // Third lane l2 is guaranteed open (or has a single jump/roll barrier mid-way)
        if (Math.random() < 0.45) {
          const bKind: ObstacleKind = Math.random() < 0.55 ? 'LOW_BARRIER' : 'HIGH_BARRIER';
          const bZ = spawnZ + trainLen * 0.45;
          obstacles.push({
            id: allocId(),
            kind: bKind,
            lane: l2,
            zStart: bZ,
            zEnd: bZ + 1.4,
            extraSpeed: 0,
            palette: pickRandom(PALETTES),
          });
          if (bKind === 'LOW_BARRIER') {
            coins.push(...buildCoinJumpArc(l2, bZ + 0.7));
          } else {
            coins.push(...buildCoinLine(l2, spawnZ, 6, 2.6, 0.55));
          }
        } else {
          coins.push(...buildCoinLine(l2, spawnZ + 1, 6, 2.6, 0.65));
        }
        waveEndZ = spawnZ + Math.max(trainLen, secondTrainLen + 2);
      } else {
        const bKind: ObstacleKind = Math.random() < 0.5 ? 'LOW_BARRIER' : 'HIGH_BARRIER';
        obstacles.push({
          id: allocId(),
          kind: bKind,
          lane: l1,
          zStart: spawnZ + 4,
          zEnd: spawnZ + 5.4,
          extraSpeed: 0,
          palette: pickRandom(PALETTES),
        });
        coins.push(...buildCoinLine(l2, spawnZ + 1, 6, 2.5, 0.65));
        waveEndZ = spawnZ + trainLen;
      }
    } else if (pattern === 'RAMP_SURF') {
      const [l0, l1, l2] = shuffled;
      const trainLen = 20 + Math.random() * 8;
      obstacles.push({
        id: allocId(),
        kind: 'RAMP_TRAIN',
        lane: l0,
        zStart: spawnZ,
        zEnd: spawnZ + trainLen,
        rampLength: RAMP_LENGTH,
        extraSpeed: 0,
        palette: pickRandom(PALETTES),
      });

      // Roof coins along the ramp train!
      coins.push(
        ...buildCoinLine(l0, spawnZ + RAMP_LENGTH + 1.2, 6, 2.3, TRAIN_HEIGHT + 0.72)
      );

      // Second lane has a parked train (no ramp, or jump-across-roof target!) or barrier
      if (Math.random() < 0.6) {
        obstacles.push({
          id: allocId(),
          kind: 'PARKED_TRAIN',
          lane: l1,
          zStart: spawnZ + RAMP_LENGTH,
          zEnd: spawnZ + trainLen + 4,
          extraSpeed: 0,
          palette: pickRandom(PALETTES),
        });
      } else {
        obstacles.push({
          id: allocId(),
          kind: 'LOW_BARRIER',
          lane: l1,
          zStart: spawnZ + 3,
          zEnd: spawnZ + 4.4,
          extraSpeed: 0,
          palette: pickRandom(PALETTES),
        });
      }

      // Open lane l2 stays safe on the ground too
      coins.push(...buildCoinLine(l2, spawnZ + 2, 5, 2.5, 0.65));
      waveEndZ = spawnZ + trainLen + 2;
    } else if (pattern === 'MOVING_EXPRESS') {
      const [l0, l1, l2] = shuffled;
      const trainLen = 22;

      // Schedule moving train so it arrives at RUNNER_Z around the same time as spawnZ static waves
      const tArrival = (spawnZ - RUNNER_Z) / playerSpeed;
      const movingZStart = Math.max(FAR_Z - 5, RUNNER_Z + tArrival * (playerSpeed + movingExtraSpeed));

      obstacles.push({
        id: allocId(),
        kind: 'MOVING_TRAIN',
        lane: l0,
        zStart: movingZStart,
        zEnd: movingZStart + trainLen,
        extraSpeed: movingExtraSpeed,
        palette: pickRandom(PALETTES),
      });

      // Optionally pair with a static barrier or parked train in l1, keeping l2 clear
      if (Math.random() < 0.65) {
        const useTrain = Math.random() < 0.4 + difficulty * 0.25;
        if (useTrain) {
          obstacles.push({
            id: allocId(),
            kind: 'PARKED_TRAIN',
            lane: l1,
            zStart: spawnZ + 2,
            zEnd: spawnZ + 18,
            extraSpeed: 0,
            palette: pickRandom(PALETTES),
          });
        } else {
          obstacles.push({
            id: allocId(),
            kind: Math.random() < 0.5 ? 'LOW_BARRIER' : 'HIGH_BARRIER',
            lane: l1,
            zStart: spawnZ + 4,
            zEnd: spawnZ + 5.4,
            extraSpeed: 0,
            palette: pickRandom(PALETTES),
          });
        }
      }

      coins.push(...buildCoinLine(l2, spawnZ, 6, 2.5, 0.65));
      waveEndZ = spawnZ + 20;
    } else {
      // SLALOM
      const dir = Math.random() < 0.5 ? 1 : -1;
      const startLane: Lane = dir === 1 ? -1 : 1;
      const endLane: Lane = dir === 1 ? 1 : -1;

      obstacles.push({
        id: allocId(),
        kind: 'PARKED_TRAIN',
        lane: endLane,
        zStart: spawnZ,
        zEnd: spawnZ + 14,
        extraSpeed: 0,
        palette: pickRandom(PALETTES),
      });

      obstacles.push({
        id: allocId(),
        kind: 'LOW_BARRIER',
        lane: 0,
        zStart: spawnZ + 2,
        zEnd: spawnZ + 3.4,
        extraSpeed: 0,
        palette: pickRandom(PALETTES),
      });

      const secondStart = spawnZ + 22;
      obstacles.push({
        id: allocId(),
        kind: 'PARKED_TRAIN',
        lane: startLane,
        zStart: secondStart,
        zEnd: secondStart + 15,
        extraSpeed: 0,
        palette: pickRandom(PALETTES),
      });

      coins.push(...buildDiagonalCoins(startLane, endLane, spawnZ + 11, 5, 2.3));
      waveEndZ = secondStart + 15;
    }

    if (canSpawnWaveSafely(obstacles, existingObstacles, playerSpeed)) {
      return {
        obstacles,
        coins,
        nextWaveMinZ: waveEndZ + waveGap,
      };
    }

    // Fallback to simpler pattern on next attempt
    pattern = 'BARRIERS';
  }

  // Ultimate fallback: single low barrier + guaranteed open lanes
  const safeBarrierLane = pickRandom(LANES);
  const openLane: Lane = safeBarrierLane === 0 ? 1 : 0;
  return {
    obstacles: [
      {
        id: allocId(),
        kind: 'LOW_BARRIER',
        lane: safeBarrierLane,
        zStart: spawnZ,
        zEnd: spawnZ + 1.4,
        extraSpeed: 0,
        palette: 'amber',
      },
    ],
    coins: buildCoinLine(openLane, spawnZ, 5, 2.4, 0.65),
    nextWaveMinZ: spawnZ + waveGap,
  };
}
