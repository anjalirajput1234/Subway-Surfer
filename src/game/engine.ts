import { soundEngine } from './audio';
import {
  BASE_SPEED,
  BEST_SCORE_STORAGE_KEY,
  DESPAWN_Z,
  FAR_Z,
  FAST_FALL_GRAVITY,
  GRAVITY,
  HIGH_BARRIER_BOTTOM,
  HIGH_BARRIER_TOP,
  JUMP_VELOCITY,
  LOW_BARRIER_HEIGHT,
  MAX_SPEED,
  RAMP_LENGTH,
  ROLL_DURATION,
  RUNNER_ROLL_HEIGHT,
  RUNNER_STAND_HEIGHT,
  RUNNER_Z,
  SPEED_ACCEL,
  TRAIN_HEIGHT,
  laneToX,
} from './constants';
import { renderFrame } from './renderer';
import { allocId, generateNextWave } from './spawner';
import type {
  Coin,
  FloatingPop,
  GamePhase,
  HudSnapshot,
  Lane,
  Obstacle,
  Particle,
  RunnerState,
} from './types';

function loadBestScore(): number {
  try {
    const raw = localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(Math.floor(score)));
  } catch {
    // Ignore storage quota issues
  }
}

function createInitialRunner(): RunnerState {
  return {
    targetLane: 0,
    visualX: 0,
    laneVelocity: 0,
    y: 0,
    vy: 0,
    groundY: 0,
    isJumping: false,
    isRolling: false,
    rollTimer: 0,
    tilt: 0,
    stridePhase: 0,
    stumbleTimer: 0,
    crashTimer: 0,
  };
}

export class SubwayGameEngine {
  public phase: GamePhase = 'TITLE_MENU';
  public runner: RunnerState = createInitialRunner();
  public obstacles: Obstacle[] = [];
  public coins: Coin[] = [];
  public particles: Particle[] = [];
  public pops: FloatingPop[] = [];

  public speed: number = BASE_SPEED;
  public distance: number = 0;
  public coinCount: number = 0;
  public bonusScore: number = 0;
  public bestScore: number = loadBestScore();
  public isNewBest: boolean = false;
  public crashReason: string = '';

  private time: number = 0;
  private nextWaveZ: number = 58;
  private previousLane: Lane = 0;
  private fastFalling: boolean = false;
  private queuedRoll: boolean = false;
  private coinCombo: number = 0;
  private coinComboTimer: number = 0;
  private shakeIntensity: number = 0;
  private shakeX: number = 0;
  private shakeY: number = 0;

  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private lastHudEmitTime: number = 0;

  constructor(onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.onHudUpdate = onHudUpdate;
    this.seedIdlePreview();
  }

  private seedIdlePreview(): void {
    this.obstacles = [
      {
        id: allocId(),
        kind: 'PARKED_TRAIN',
        lane: -1,
        zStart: 32,
        zEnd: 54,
        extraSpeed: 0,
        palette: 'cobalt',
      },
      {
        id: allocId(),
        kind: 'PARKED_TRAIN',
        lane: 1,
        zStart: 48,
        zEnd: 70,
        extraSpeed: 0,
        palette: 'crimson',
      },
    ];
    this.coins = [];
    for (let i = 0; i < 6; i++) {
      this.coins.push({
        id: allocId(),
        lane: 0,
        x: 0,
        y: 0.65,
        z: 22 + i * 3.5,
        collected: false,
        collectTimer: 0,
      });
    }
  }

  public startNewRun(): void {
    this.phase = 'PLAYING';
    this.runner = createInitialRunner();
    this.obstacles = [];
    this.coins = [];
    this.particles = [];
    this.pops = [];
    this.speed = BASE_SPEED;
    this.distance = 0;
    this.coinCount = 0;
    this.bonusScore = 0;
    this.isNewBest = false;
    this.crashReason = '';
    this.nextWaveZ = 56;
    this.previousLane = 0;
    this.fastFalling = false;
    this.queuedRoll = false;
    this.coinCombo = 0;
    this.coinComboTimer = 0;
    this.shakeIntensity = 0;
    this.shakeX = 0;
    this.shakeY = 0;

    // Pre-populate initial runway waves up to FAR_Z
    while (this.nextWaveZ < FAR_Z) {
      const wave = generateNextWave(
        this.nextWaveZ,
        this.speed,
        this.obstacles,
        this.distance
      );
      this.obstacles.push(...wave.obstacles);
      this.coins.push(...wave.coins);
      this.nextWaveZ = wave.nextWaveMinZ;
    }

    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      this.emitHud(true);
    } else if (this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      this.emitHud(true);
    }
  }

  public getCurrentScore(): number {
    return Math.floor(this.distance * 1.4 + this.bonusScore);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      phase: this.phase,
      score: this.getCurrentScore(),
      bestScore: this.bestScore,
      coins: this.coinCount,
      distance: Math.floor(this.distance),
      speedMultiplier: Number((this.speed / BASE_SPEED).toFixed(1)),
      stumbleActive: this.runner.stumbleTimer > 0,
      isNewBest: this.isNewBest,
      crashReason: this.crashReason,
    };
  }

  private emitHud(force = false): void {
    if (force || this.time - this.lastHudEmitTime >= 0.08) {
      this.lastHudEmitTime = this.time;
      this.onHudUpdate(this.getHudSnapshot());
    }
  }

  public moveLane(delta: -1 | 1): void {
    if (this.phase !== 'PLAYING') return;
    const nextLane = Math.max(-1, Math.min(1, this.runner.targetLane + delta)) as Lane;
    if (nextLane === this.runner.targetLane) return;

    this.previousLane = this.runner.targetLane;
    this.runner.targetLane = nextLane;
    soundEngine.playLaneSwitch();

    // Subtle dust puff on lane switch
    if (this.runner.y <= this.runner.groundY + 0.1) {
      this.spawnDust(this.runner.visualX, this.runner.y + 0.1, RUNNER_Z, 4, '#CBD5E1');
    }
  }

  public jump(): void {
    if (this.phase !== 'PLAYING') return;
    const onGround = this.runner.y <= this.runner.groundY + 0.08;
    if (!onGround) return;

    this.runner.vy = JUMP_VELOCITY;
    this.runner.isJumping = true;
    this.runner.isRolling = false;
    this.runner.rollTimer = 0;
    this.fastFalling = false;
    this.queuedRoll = false;
    soundEngine.playJump();
    this.spawnDust(this.runner.visualX, this.runner.groundY + 0.08, RUNNER_Z, 6, '#E2E8F0');
  }

  public roll(): void {
    if (this.phase !== 'PLAYING') return;
    const onGround = this.runner.y <= this.runner.groundY + 0.08;
    if (!onGround) {
      // Fast-fall slam to ground and trigger roll on landing!
      this.fastFalling = true;
      this.queuedRoll = true;
      if (this.runner.vy > -6) {
        this.runner.vy = -8;
      }
      return;
    }

    this.startRoll();
  }

  private startRoll(): void {
    this.runner.isRolling = true;
    this.runner.rollTimer = ROLL_DURATION;
    this.queuedRoll = false;
    soundEngine.playRoll();
    this.spawnDust(this.runner.visualX, this.runner.groundY + 0.1, RUNNER_Z, 5, '#FDE68A');
  }

  private spawnDust(x: number, y: number, z: number, count: number, color: string): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.45,
        y: y + Math.random() * 0.25,
        z: z + (Math.random() - 0.5) * 0.4,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 1.2 + Math.random() * 2.4,
        vz: -2 - Math.random() * 3,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
        color,
        size: 0.07 + Math.random() * 0.06,
      });
    }
  }

  private spawnBurst(x: number, y: number, z: number, color: string, count = 12): void {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const spd = 2.5 + Math.random() * 4.5;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: 1.5 + Math.random() * 4.2,
        vz: Math.sin(ang) * spd * 0.4,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        color,
        size: 0.08 + Math.random() * 0.06,
      });
    }
  }

  private addPop(text: string, x: number, y: number, z: number, color: string): void {
    this.pops.push({
      id: allocId(),
      text,
      x,
      y,
      z,
      life: 0.65,
      maxLife: 0.65,
      color,
    });
  }

  private triggerCrash(reason: string): void {
    this.phase = 'CRASHING';
    this.crashReason = reason;
    this.runner.crashTimer = 0.45;
    this.shakeIntensity = 0.42;
    soundEngine.playCrash();
    this.spawnBurst(this.runner.visualX, this.runner.y + 0.8, RUNNER_Z, '#EF4444', 18);
    this.spawnBurst(this.runner.visualX, this.runner.y + 0.8, RUNNER_Z, '#FACC15', 10);

    const finalScore = this.getCurrentScore();
    if (finalScore > this.bestScore) {
      this.bestScore = finalScore;
      this.isNewBest = true;
      saveBestScore(finalScore);
    }

    this.emitHud(true);
  }

  private triggerStumble(bounceToLane: Lane): void {
    if (this.runner.stumbleTimer > 0) {
      this.triggerCrash('Double stumble into obstacle');
      return;
    }
    this.runner.stumbleTimer = 2.4;
    this.runner.targetLane = bounceToLane;
    this.shakeIntensity = 0.24;
    soundEngine.playStumble();
    this.spawnBurst(this.runner.visualX, this.runner.y + 0.8, RUNNER_Z, '#F97316', 10);
    this.addPop('STUMBLE!', this.runner.visualX, this.runner.y + 1.9, RUNNER_Z, '#FB923C');
    this.emitHud(true);
  }

  public update(rawDt: number): void {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.time += dt;

    if (this.phase === 'TITLE_MENU') {
      // Gentle idle animation on title screen
      this.runner.stridePhase += dt * 7.5;
      this.distance += dt * 9;
      return;
    }

    if (this.phase === 'PAUSED' || this.phase === 'GAME_OVER') {
      return;
    }

    if (this.phase === 'CRASHING') {
      this.runner.crashTimer -= dt;
      this.updateParticlesAndShake(dt);
      if (this.runner.crashTimer <= 0) {
        this.phase = 'GAME_OVER';
        if (this.isNewBest) {
          soundEngine.playNewBest();
        }
        this.emitHud(true);
      }
      return;
    }

    // --- PLAYING UPDATE ---
    this.speed = Math.min(MAX_SPEED, this.speed + SPEED_ACCEL * dt);
    const moveDz = this.speed * dt;
    this.distance += moveDz;
    this.nextWaveZ -= moveDz;

    // Coin combo decay
    if (this.coinComboTimer > 0) {
      this.coinComboTimer -= dt;
      if (this.coinComboTimer <= 0) {
        this.coinCombo = 0;
      }
    }

    if (this.runner.stumbleTimer > 0) {
      this.runner.stumbleTimer = Math.max(0, this.runner.stumbleTimer - dt);
    }

    // Smooth lateral lane interpolation + banking tilt
    const targetX = laneToX(this.runner.targetLane);
    const diffX = targetX - this.runner.visualX;
    const prevX = this.runner.visualX;
    this.runner.visualX += diffX * Math.min(1, dt * 16.5);
    if (Math.abs(targetX - this.runner.visualX) < 0.015) {
      this.runner.visualX = targetX;
    }
    const instantVx = (this.runner.visualX - prevX) / dt;
    const targetTilt = Math.max(-0.24, Math.min(0.24, instantVx * 0.018));
    this.runner.tilt += (targetTilt - this.runner.tilt) * Math.min(1, dt * 18);

    // Move obstacles & coins toward camera
    for (const obs of this.obstacles) {
      const obsDz = (this.speed + obs.extraSpeed) * dt;
      obs.zStart -= obsDz;
      obs.zEnd -= obsDz;
    }
    for (const c of this.coins) {
      c.z -= moveDz;
    }

    // Despawn passed obstacles & coins
    this.obstacles = this.obstacles.filter((o) => o.zEnd > DESPAWN_Z);
    this.coins = this.coins.filter((c) => !c.collected && c.z > DESPAWN_Z);

    // Spawn upcoming waves to keep horizon full
    while (this.nextWaveZ < FAR_Z) {
      const wave = generateNextWave(
        this.nextWaveZ,
        this.speed,
        this.obstacles,
        this.distance
      );
      this.obstacles.push(...wave.obstacles);
      this.coins.push(...wave.coins);
      this.nextWaveZ = wave.nextWaveMinZ;
    }

    // Determine supporting ground height (ground = 0, or ramp/train roof)
    let surfaceY = 0;
    for (const obs of this.obstacles) {
      if (obs.kind !== 'PARKED_TRAIN' && obs.kind !== 'RAMP_TRAIN' && obs.kind !== 'MOVING_TRAIN') {
        continue;
      }
      const obsX = laneToX(obs.lane);
      if (Math.abs(this.runner.visualX - obsX) > 0.96) continue;

      if (obs.kind === 'RAMP_TRAIN') {
        const rampLen = obs.rampLength ?? RAMP_LENGTH;
        if (RUNNER_Z >= obs.zStart - 0.2 && RUNNER_Z <= obs.zStart + rampLen) {
          const t = Math.max(0, Math.min(1, (RUNNER_Z - obs.zStart) / rampLen));
          surfaceY = Math.max(surfaceY, t * TRAIN_HEIGHT);
        } else if (
          RUNNER_Z > obs.zStart + rampLen &&
          RUNNER_Z <= obs.zEnd &&
          this.runner.y >= TRAIN_HEIGHT - 0.45
        ) {
          surfaceY = Math.max(surfaceY, TRAIN_HEIGHT);
        }
      } else if (
        RUNNER_Z >= obs.zStart - 0.15 &&
        RUNNER_Z <= obs.zEnd &&
        this.runner.y >= TRAIN_HEIGHT - 0.45
      ) {
        surfaceY = Math.max(surfaceY, TRAIN_HEIGHT);
      }
    }
    this.runner.groundY = surfaceY;

    // Vertical physics (Jump & Gravity)
    if (this.runner.y > surfaceY || this.runner.vy > 0) {
      const g = this.fastFalling ? FAST_FALL_GRAVITY : GRAVITY;
      this.runner.vy -= g * dt;
      this.runner.y += this.runner.vy * dt;

      if (this.runner.y <= surfaceY) {
        this.runner.y = surfaceY;
        this.runner.vy = 0;
        this.runner.isJumping = false;
        this.fastFalling = false;
        if (this.queuedRoll) {
          this.startRoll();
        }
      }
    } else {
      this.runner.y = surfaceY;
      this.runner.vy = 0;
      this.runner.isJumping = false;
    }

    // Roll timer
    if (this.runner.isRolling) {
      this.runner.rollTimer -= dt;
      if (this.runner.rollTimer <= 0) {
        this.runner.isRolling = false;
        this.runner.rollTimer = 0;
      }
    }

    // Running stride phase synced to forward speed
    this.runner.stridePhase += dt * (this.speed * 0.62);

    // Coin pickup checks
    const runnerMidY = this.runner.y + (this.runner.isRolling ? 0.42 : 0.85);
    for (const coin of this.coins) {
      if (coin.collected) continue;
      if (
        Math.abs(coin.z - RUNNER_Z) < 1.15 &&
        Math.abs(coin.x - this.runner.visualX) < 1.05 &&
        Math.abs(coin.y - runnerMidY) < 1.15
      ) {
        coin.collected = true;
        this.coinCount += 1;
        this.bonusScore += 25;
        this.coinCombo += 1;
        this.coinComboTimer = 1.1;
        soundEngine.playCoin(this.coinCombo);
        this.spawnBurst(coin.x, coin.y, coin.z, '#FACC15', 7);
        this.addPop('+25', coin.x, coin.y + 0.45, coin.z, '#FEF08A');
      }
    }

    // Obstacle collision checks
    const runnerTopY =
      this.runner.y + (this.runner.isRolling ? RUNNER_ROLL_HEIGHT : RUNNER_STAND_HEIGHT);

    for (const obs of this.obstacles) {
      const obsX = laneToX(obs.lane);
      const dx = Math.abs(this.runner.visualX - obsX);
      if (dx > 0.88) continue;

      if (obs.kind === 'LOW_BARRIER') {
        if (
          RUNNER_Z >= obs.zStart - 0.36 &&
          RUNNER_Z <= obs.zEnd + 0.25 &&
          this.runner.y < LOW_BARRIER_HEIGHT - 0.14
        ) {
          this.triggerCrash('Hit a track barrier');
          return;
        }
      } else if (obs.kind === 'HIGH_BARRIER') {
        if (
          RUNNER_Z >= obs.zStart - 0.36 &&
          RUNNER_Z <= obs.zEnd + 0.25 &&
          runnerTopY > HIGH_BARRIER_BOTTOM + 0.08 &&
          this.runner.y < HIGH_BARRIER_TOP - 0.2
        ) {
          this.triggerCrash('Hit an overhead signal');
          return;
        }
      } else {
        // Train collision
        const rampLen = obs.kind === 'RAMP_TRAIN' ? obs.rampLength ?? RAMP_LENGTH : 0;
        const bodyStart = obs.zStart + rampLen;

        // Climbing ramp or riding roof is safe
        if (this.runner.y >= TRAIN_HEIGHT - 0.42) continue;
        if (obs.kind === 'RAMP_TRAIN' && RUNNER_Z >= obs.zStart - 0.3 && RUNNER_Z <= bodyStart + 0.25) {
          continue;
        }

        // Front face collision -> instant crash
        if (RUNNER_Z >= bodyStart - 0.38 && RUNNER_Z <= bodyStart + 1.35) {
          this.triggerCrash(
            obs.kind === 'MOVING_TRAIN' ? 'Hit an oncoming train' : 'Hit a parked train'
          );
          return;
        }

        // Side scrape into a train mid-body -> stumble & bounce back!
        if (
          RUNNER_Z > bodyStart + 1.35 &&
          RUNNER_Z < obs.zEnd - 0.15 &&
          !obs.stumbled
        ) {
          obs.stumbled = true;
          const safeReturnLane: Lane =
            this.previousLane !== obs.lane
              ? this.previousLane
              : ((obs.lane === 0 ? 1 : 0) as Lane);
          this.triggerStumble(safeReturnLane);
          if (this.phase !== 'PLAYING') return;
        }
      }
    }

    this.updateParticlesAndShake(dt);
    this.emitHud(false);
  }

  private updateParticlesAndShake(dt: number): void {
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.vy -= 9.8 * dt;
      pt.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const pop of this.pops) {
      pop.y += 1.6 * dt;
      pop.life -= dt;
    }
    this.pops = this.pops.filter((p) => p.life > 0);

    if (this.shakeIntensity > 0) {
      this.shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  public render(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    renderFrame(ctx, {
      width,
      height,
      time: this.time,
      distance: this.distance,
      speed: this.speed,
      speedMultiplier: this.speed / BASE_SPEED,
      runner: this.runner,
      obstacles: this.obstacles,
      coins: this.coins,
      particles: this.particles,
      pops: this.pops,
      shakeX: this.shakeX,
      shakeY: this.shakeY,
      isCrashing: this.phase === 'CRASHING' || this.phase === 'GAME_OVER',
    });
  }
}
