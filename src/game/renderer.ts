import {
  FAR_Z,
  HIGH_BARRIER_BOTTOM,
  HIGH_BARRIER_TOP,
  LANE_WIDTH,
  LOW_BARRIER_HEIGHT,
  RAMP_LENGTH,
  RUNNER_Z,
  TRAIN_HEIGHT,
  TRAIN_WIDTH,
  laneToX,
} from './constants';
import type {
  Coin,
  FloatingPop,
  Obstacle,
  Particle,
  RunnerState,
  TrainPalette,
} from './types';

export interface RenderContextState {
  width: number;
  height: number;
  time: number;
  distance: number;
  speed: number;
  speedMultiplier: number;
  runner: RunnerState;
  obstacles: Obstacle[];
  coins: Coin[];
  particles: Particle[];
  pops: FloatingPop[];
  shakeX: number;
  shakeY: number;
  isCrashing: boolean;
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  scale: number;
}

interface Camera {
  x: number;
  y: number;
  z: number;
  horizonY: number;
  centerX: number;
  focalLength: number;
}

const NEAR_Z = 0.85;

const PALETTE_COLORS: Record<
  TrainPalette,
  { body: string; dark: string; stripe: string; roof: string; accent: string }
> = {
  cobalt: {
    body: '#2563EB',
    dark: '#1E3A8A',
    stripe: '#FACC15',
    roof: '#CBD5E1',
    accent: '#60A5FA',
  },
  crimson: {
    body: '#DC2626',
    dark: '#7F1D1D',
    stripe: '#F8FAFC',
    roof: '#CBD5E1',
    accent: '#F87171',
  },
  emerald: {
    body: '#059669',
    dark: '#064E3B',
    stripe: '#FDE047',
    roof: '#CBD5E1',
    accent: '#34D399',
  },
  amber: {
    body: '#D97706',
    dark: '#78350F',
    stripe: '#1E293B',
    roof: '#E2E8F0',
    accent: '#FBBF24',
  },
};

function projectPoint(cam: Camera, x: number, y: number, z: number): ProjectedPoint {
  const cz = Math.max(NEAR_Z, z - cam.z);
  const scale = cam.focalLength / cz;
  return {
    sx: cam.centerX + (x - cam.x) * scale,
    sy: cam.horizonY + (cam.y - y) * scale,
    scale,
  };
}

function fogAlpha(z: number): number {
  if (z <= 82) return 0;
  return Math.min(0.88, ((z - 82) / (FAR_Z - 82)) * 0.88);
}

function drawQuad(
  ctx: CanvasRenderingContext2D,
  p1: ProjectedPoint,
  p2: ProjectedPoint,
  p3: ProjectedPoint,
  p4: ProjectedPoint,
  fill: string,
  stroke?: string
): void {
  ctx.beginPath();
  ctx.moveTo(p1.sx, p1.sy);
  ctx.lineTo(p2.sx, p2.sy);
  ctx.lineTo(p3.sx, p3.sy);
  ctx.lineTo(p4.sx, p4.sy);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawSkyAndCity(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  width: number,
  height: number
): void {
  // Crisp sunlit late-afternoon sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, cam.horizonY + 12);
  skyGrad.addColorStop(0, '#0F172A');
  skyGrad.addColorStop(0.45, '#1D4ED8');
  skyGrad.addColorStop(0.82, '#60A5FA');
  skyGrad.addColorStop(1, '#FDE68A');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, cam.horizonY + 12);

  // Subtle warm sun glow near horizon
  const sunX = cam.centerX - cam.x * 8 + width * 0.14;
  const sunY = cam.horizonY - height * 0.08;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, width * 0.24);
  sunGlow.addColorStop(0, 'rgba(254, 249, 195, 0.72)');
  sunGlow.addColorStop(0.35, 'rgba(253, 224, 71, 0.22)');
  sunGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, width, cam.horizonY + 20);

  // Parallax city skyline silhouettes
  const parallax = -cam.x * 11;
  const buildings = [
    { x: -0.58, w: 0.075, h: 0.14, color: '#1E293B' },
    { x: -0.49, w: 0.06, h: 0.2, color: '#0F172A' },
    { x: -0.41, w: 0.09, h: 0.12, color: '#334155' },
    { x: -0.31, w: 0.065, h: 0.23, color: '#1E293B' },
    { x: -0.23, w: 0.08, h: 0.15, color: '#0F172A' },
    { x: -0.14, w: 0.055, h: 0.18, color: '#334155' },
    { x: 0.09, w: 0.065, h: 0.19, color: '#1E293B' },
    { x: 0.17, w: 0.085, h: 0.13, color: '#334155' },
    { x: 0.26, w: 0.06, h: 0.24, color: '#0F172A' },
    { x: 0.34, w: 0.095, h: 0.16, color: '#1E293B' },
    { x: 0.45, w: 0.07, h: 0.21, color: '#0F172A' },
    { x: 0.54, w: 0.08, h: 0.13, color: '#334155' },
  ];

  for (const b of buildings) {
    const bx = cam.centerX + parallax + b.x * width;
    const bw = b.w * width;
    const bh = b.h * height;
    ctx.fillStyle = b.color;
    ctx.fillRect(bx, cam.horizonY - bh, bw, bh + 4);
  }

  // Ground fill below horizon
  const groundGrad = ctx.createLinearGradient(0, cam.horizonY, 0, height);
  groundGrad.addColorStop(0, '#475569');
  groundGrad.addColorStop(0.25, '#334155');
  groundGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, cam.horizonY, width, height - cam.horizonY);
}

function drawTrackAndEnvironment(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  distance: number
): void {
  const trackHalfW = LANE_WIDTH * 1.5 + 0.55;
  const platOuterW = trackHalfW + 3.2;

  const nearZ = NEAR_Z;
  const farZ = FAR_Z;

  // Ballast bed trapezoid
  const blNear = projectPoint(cam, -trackHalfW, 0, nearZ);
  const brNear = projectPoint(cam, trackHalfW, 0, nearZ);
  const brFar = projectPoint(cam, trackHalfW, 0, farZ);
  const blFar = projectPoint(cam, -trackHalfW, 0, farZ);
  drawQuad(ctx, blNear, brNear, brFar, blFar, '#292524');

  // Left and right elevated concrete station platforms
  const platH = 0.68;
  const lpOutNear = projectPoint(cam, -platOuterW, platH, nearZ);
  const lpInNear = projectPoint(cam, -trackHalfW, platH, nearZ);
  const lpInFar = projectPoint(cam, -trackHalfW, platH, farZ);
  const lpOutFar = projectPoint(cam, -platOuterW, platH, farZ);
  drawQuad(ctx, lpOutNear, lpInNear, lpInFar, lpOutFar, '#94A3B8');

  // Left platform vertical curb wall + yellow tactile edge
  const lpBaseNear = projectPoint(cam, -trackHalfW, 0, nearZ);
  const lpBaseFar = projectPoint(cam, -trackHalfW, 0, farZ);
  drawQuad(ctx, lpBaseNear, lpInNear, lpInFar, lpBaseFar, '#475569');

  const lyInNear = projectPoint(cam, -trackHalfW - 0.22, platH + 0.01, nearZ);
  const lyInFar = projectPoint(cam, -trackHalfW - 0.22, platH + 0.01, farZ);
  drawQuad(ctx, lyInNear, lpInNear, lpInFar, lyInFar, '#FACC15');

  // Right platform top & vertical curb wall + yellow tactile edge
  const rpInNear = projectPoint(cam, trackHalfW, platH, nearZ);
  const rpOutNear = projectPoint(cam, platOuterW, platH, nearZ);
  const rpOutFar = projectPoint(cam, platOuterW, platH, farZ);
  const rpInFar = projectPoint(cam, trackHalfW, platH, farZ);
  drawQuad(ctx, rpInNear, rpOutNear, rpOutFar, rpInFar, '#94A3B8');

  const rpBaseNear = projectPoint(cam, trackHalfW, 0, nearZ);
  const rpBaseFar = projectPoint(cam, trackHalfW, 0, farZ);
  drawQuad(ctx, rpBaseNear, rpInNear, rpInFar, rpBaseFar, '#475569');

  const ryOutNear = projectPoint(cam, trackHalfW + 0.22, platH + 0.01, nearZ);
  const ryOutFar = projectPoint(cam, trackHalfW + 0.22, platH + 0.01, farZ);
  drawQuad(ctx, rpInNear, ryOutNear, ryOutFar, rpInFar, '#FACC15');

  // Side retaining brick/concrete walls further out
  const wallH = 3.2;
  const lwBotNear = projectPoint(cam, -platOuterW, platH, nearZ);
  const lwTopNear = projectPoint(cam, -platOuterW, platH + wallH, nearZ);
  const lwTopFar = projectPoint(cam, -platOuterW, platH + wallH, farZ);
  const lwBotFar = projectPoint(cam, -platOuterW, platH, farZ);
  drawQuad(ctx, lwBotNear, lwTopNear, lwTopFar, lwBotFar, '#64748B');

  const rwBotNear = projectPoint(cam, platOuterW, platH, nearZ);
  const rwTopNear = projectPoint(cam, platOuterW, platH + wallH, nearZ);
  const rwTopFar = projectPoint(cam, platOuterW, platH + wallH, farZ);
  const rwBotFar = projectPoint(cam, platOuterW, platH, farZ);
  drawQuad(ctx, rwBotNear, rwTopNear, rwTopFar, rwBotFar, '#64748B');

  // Lane divider gravel strips (subtle contrast between the 3 tracks)
  for (const lane of [-1, 0, 1] as const) {
    const cx = laneToX(lane);
    const bedW = 0.96;
    const n1 = projectPoint(cam, cx - bedW, 0.01, nearZ);
    const n2 = projectPoint(cam, cx + bedW, 0.01, nearZ);
    const f2 = projectPoint(cam, cx + bedW, 0.01, farZ);
    const f1 = projectPoint(cam, cx - bedW, 0.01, farZ);
    drawQuad(ctx, n1, n2, f2, f1, '#1C1917');
  }

  // Scrolling wooden/concrete sleepers across all 3 lanes
  const sleeperSpacing = 2.6;
  const sleeperOffset = distance % sleeperSpacing;
  for (let z = 2.0 - sleeperOffset; z < farZ - 5; z += sleeperSpacing) {
    if (z < nearZ) continue;
    const zBack = z + 0.42;
    const alpha = Math.max(0.1, 1 - z / farZ);
    ctx.fillStyle = `rgba(120, 113, 108, ${0.55 * alpha})`;

    for (const lane of [-1, 0, 1] as const) {
      const cx = laneToX(lane);
      const sw = 0.92;
      const p1 = projectPoint(cam, cx - sw, 0.02, z);
      const p2 = projectPoint(cam, cx + sw, 0.02, z);
      const p3 = projectPoint(cam, cx + sw, 0.02, zBack);
      const p4 = projectPoint(cam, cx - sw, 0.02, zBack);
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.lineTo(p3.sx, p3.sy);
      ctx.lineTo(p4.sx, p4.sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Polished steel rails (2 per lane = 6 rails)
  for (const lane of [-1, 0, 1] as const) {
    const cx = laneToX(lane);
    for (const railOff of [-0.66, 0.66]) {
      const rx = cx + railOff;
      const rHalf = 0.065;
      const p1 = projectPoint(cam, rx - rHalf, 0.06, nearZ);
      const p2 = projectPoint(cam, rx + rHalf, 0.06, nearZ);
      const p3 = projectPoint(cam, rx + rHalf, 0.06, farZ);
      const p4 = projectPoint(cam, rx - rHalf, 0.06, farZ);
      drawQuad(ctx, p1, p2, p3, p4, '#E2E8F0');
    }
  }

  // Scrolling overhead steel catenary gantries & wall pillars (major speed cue!)
  const archSpacing = 22;
  const archOffset = distance % archSpacing;
  const archZList: number[] = [];
  for (let z = 6.0 - archOffset; z < farZ - 4; z += archSpacing) {
    if (z >= 1.5) archZList.push(z);
  }
  for (let i = archZList.length - 1; i >= 0; i--) {
    const z = archZList[i];
    const alpha = Math.max(0.15, 1 - z / farZ);
    const lBot = projectPoint(cam, -trackHalfW - 0.15, platH, z);
    const lTop = projectPoint(cam, -trackHalfW - 0.15, 5.4, z);
    const rTop = projectPoint(cam, trackHalfW + 0.15, 5.4, z);
    const rBot = projectPoint(cam, trackHalfW + 0.15, platH, z);

    const beamThick = Math.max(1.5, 0.22 * lTop.scale);
    ctx.strokeStyle = `rgba(51, 65, 85, ${alpha * 0.88})`;
    ctx.lineWidth = beamThick;
    ctx.beginPath();
    ctx.moveTo(lBot.sx, lBot.sy);
    ctx.lineTo(lTop.sx, lTop.sy);
    ctx.lineTo(rTop.sx, rTop.sy);
    ctx.lineTo(rBot.sx, rBot.sy);
    ctx.stroke();

    // Subtle overhead signal lamp box
    const lamp = projectPoint(cam, 0, 5.2, z);
    const lampR = Math.max(1.2, 0.16 * lamp.scale);
    ctx.fillStyle = `rgba(251, 191, 36, ${alpha * 0.75})`;
    ctx.beginPath();
    ctx.arc(lamp.sx, lamp.sy, lampR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Horizon atmospheric haze band
  const hBand = projectPoint(cam, 0, 0, farZ);
  const haze = ctx.createLinearGradient(0, hBand.sy - 24, 0, hBand.sy + 26);
  haze.addColorStop(0, 'rgba(253, 230, 138, 0)');
  haze.addColorStop(0.5, 'rgba(226, 232, 240, 0.55)');
  haze.addColorStop(1, 'rgba(226, 232, 240, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, hBand.sy - 24, cam.centerX * 2, 50);
}

function drawLowBarrier(ctx: CanvasRenderingContext2D, cam: Camera, obs: Obstacle): void {
  if (obs.zEnd < NEAR_Z || obs.zStart > FAR_Z) return;
  const cx = laneToX(obs.lane);
  const z = Math.max(NEAR_Z, obs.zStart);
  const halfW = 0.96;

  // Steel support legs
  for (const lx of [cx - halfW + 0.16, cx + halfW - 0.16]) {
    const legTop = projectPoint(cam, lx, LOW_BARRIER_HEIGHT, z);
    const legBot = projectPoint(cam, lx, 0, z);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(2, 0.11 * legBot.scale);
    ctx.beginPath();
    ctx.moveTo(legBot.sx, legBot.sy);
    ctx.lineTo(legTop.sx, legTop.sy);
    ctx.stroke();
  }

  // Main horizontal striped board
  const pTL = projectPoint(cam, cx - halfW, LOW_BARRIER_HEIGHT, z);
  const pTR = projectPoint(cam, cx + halfW, LOW_BARRIER_HEIGHT, z);
  const pBR = projectPoint(cam, cx + halfW, LOW_BARRIER_HEIGHT - 0.46, z);
  const pBL = projectPoint(cam, cx - halfW, LOW_BARRIER_HEIGHT - 0.46, z);

  drawQuad(ctx, pTL, pTR, pBR, pBL, '#EA580C', '#7C2D12');

  // Crisp white/amber warning stripes across the board
  const stripeCount = 4;
  for (let i = 0; i < stripeCount; i++) {
    const u0 = (i * 2) / (stripeCount * 2);
    const u1 = (i * 2 + 1) / (stripeCount * 2);
    const x0 = cx - halfW + u0 * (halfW * 2);
    const x1 = cx - halfW + u1 * (halfW * 2);
    const sTL = projectPoint(cam, x0, LOW_BARRIER_HEIGHT - 0.03, z);
    const sTR = projectPoint(cam, x1, LOW_BARRIER_HEIGHT - 0.03, z);
    const sBR = projectPoint(cam, x1 - 0.12, LOW_BARRIER_HEIGHT - 0.43, z);
    const sBL = projectPoint(cam, x0 - 0.12, LOW_BARRIER_HEIGHT - 0.43, z);
    drawQuad(ctx, sTL, sTR, sBR, sBL, '#FEF08A');
  }

  // Ground shadow
  const shL = projectPoint(cam, cx - halfW, 0.02, z + 0.35);
  const shR = projectPoint(cam, cx + halfW, 0.02, z + 0.35);
  const shFL = projectPoint(cam, cx - halfW, 0.02, z - 0.2);
  const shFR = projectPoint(cam, cx + halfW, 0.02, z - 0.2);
  drawQuad(ctx, shFL, shFR, shR, shL, 'rgba(15, 23, 42, 0.35)');
}

function drawHighBarrier(ctx: CanvasRenderingContext2D, cam: Camera, obs: Obstacle): void {
  if (obs.zEnd < NEAR_Z || obs.zStart > FAR_Z) return;
  const cx = laneToX(obs.lane);
  const z = Math.max(NEAR_Z, obs.zStart);
  const halfW = 1.02;

  // Vertical side support posts leaving open space underneath for rolling!
  for (const lx of [cx - halfW + 0.1, cx + halfW - 0.1]) {
    const bot = projectPoint(cam, lx, 0, z);
    const top = projectPoint(cam, lx, HIGH_BARRIER_TOP, z);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(2, 0.12 * bot.scale);
    ctx.beginPath();
    ctx.moveTo(bot.sx, bot.sy);
    ctx.lineTo(top.sx, top.sy);
    ctx.stroke();
  }

  // Overhead clearance beam
  const pTL = projectPoint(cam, cx - halfW, HIGH_BARRIER_TOP, z);
  const pTR = projectPoint(cam, cx + halfW, HIGH_BARRIER_TOP, z);
  const pBR = projectPoint(cam, cx + halfW, HIGH_BARRIER_BOTTOM, z);
  const pBL = projectPoint(cam, cx - halfW, HIGH_BARRIER_BOTTOM, z);
  drawQuad(ctx, pTL, pTR, pBR, pBL, '#1E293B', '#0F172A');

  // High-contrast yellow clearance stripe at the bottom edge + down arrow chevron
  const cTL = projectPoint(cam, cx - halfW, HIGH_BARRIER_BOTTOM + 0.32, z);
  const cTR = projectPoint(cam, cx + halfW, HIGH_BARRIER_BOTTOM + 0.32, z);
  drawQuad(ctx, cTL, cTR, pBR, pBL, '#FACC15');

  // Center chevron indicating "DUCK / ROLL UNDER"
  const chevTopL = projectPoint(cam, cx - 0.28, HIGH_BARRIER_BOTTOM + 0.92, z);
  const chevTopR = projectPoint(cam, cx + 0.28, HIGH_BARRIER_BOTTOM + 0.92, z);
  const chevMid = projectPoint(cam, cx, HIGH_BARRIER_BOTTOM + 0.5, z);
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = Math.max(2, 0.08 * chevMid.scale);
  ctx.beginPath();
  ctx.moveTo(chevTopL.sx, chevTopL.sy);
  ctx.lineTo(chevMid.sx, chevMid.sy);
  ctx.lineTo(chevTopR.sx, chevTopR.sy);
  ctx.stroke();
}

function drawTrain(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  obs: Obstacle,
  time: number
): void {
  if (obs.zEnd < NEAR_Z || obs.zStart > FAR_Z) return;

  const cx = laneToX(obs.lane);
  const halfW = TRAIN_WIDTH * 0.5;
  const hasRamp = obs.kind === 'RAMP_TRAIN';
  const rampLen = hasRamp ? obs.rampLength ?? RAMP_LENGTH : 0;

  const bodyStartZ = Math.max(NEAR_Z, obs.zStart + rampLen);
  const bodyEndZ = Math.min(FAR_Z + 8, obs.zEnd);

  const colors = PALETTE_COLORS[obs.palette];
  const fog = fogAlpha(obs.zStart);

  // Draw Train Body if visible ahead of near clip
  if (bodyEndZ > bodyStartZ) {
    const fBL = projectPoint(cam, cx - halfW, 0.22, bodyStartZ);
    const fBR = projectPoint(cam, cx + halfW, 0.22, bodyStartZ);
    const fTR = projectPoint(cam, cx + halfW, TRAIN_HEIGHT, bodyStartZ);
    const fTL = projectPoint(cam, cx - halfW, TRAIN_HEIGHT, bodyStartZ);

    const bBL = projectPoint(cam, cx - halfW, 0.22, bodyEndZ);
    const bBR = projectPoint(cam, cx + halfW, 0.22, bodyEndZ);
    const bTR = projectPoint(cam, cx + halfW, TRAIN_HEIGHT, bodyEndZ);
    const bTL = projectPoint(cam, cx - halfW, TRAIN_HEIGHT, bodyEndZ);

    // Ground shadow beneath train
    const s1 = projectPoint(cam, cx - halfW - 0.08, 0.03, bodyStartZ);
    const s2 = projectPoint(cam, cx + halfW + 0.08, 0.03, bodyStartZ);
    const s3 = projectPoint(cam, cx + halfW + 0.08, 0.03, bodyEndZ);
    const s4 = projectPoint(cam, cx - halfW - 0.08, 0.03, bodyEndZ);
    drawQuad(ctx, s1, s2, s3, s4, 'rgba(15, 23, 42, 0.5)');

    // Left or Right visible side wall depending on cameraX
    if (cam.x < cx - halfW * 0.65) {
      // Camera is to the left -> draw left side wall
      drawQuad(ctx, bTL, fTL, fBL, bBL, colors.dark, '#0F172A');
      // Side stripe
      const stFT = projectPoint(cam, cx - halfW, 1.15, bodyStartZ);
      const stFB = projectPoint(cam, cx - halfW, 0.92, bodyStartZ);
      const stBT = projectPoint(cam, cx - halfW, 1.15, bodyEndZ);
      const stBB = projectPoint(cam, cx - halfW, 0.92, bodyEndZ);
      drawQuad(ctx, stBT, stFT, stFB, stBB, colors.stripe);
    } else if (cam.x > cx + halfW * 0.65) {
      // Camera is to the right -> draw right side wall
      drawQuad(ctx, fTR, bTR, bBR, fBR, colors.dark, '#0F172A');
      const stFT = projectPoint(cam, cx + halfW, 1.15, bodyStartZ);
      const stFB = projectPoint(cam, cx + halfW, 0.92, bodyStartZ);
      const stBT = projectPoint(cam, cx + halfW, 1.15, bodyEndZ);
      const stBB = projectPoint(cam, cx + halfW, 0.92, bodyEndZ);
      drawQuad(ctx, stFT, stBT, stBB, stFB, colors.stripe);
    }

    // Roof top surface (always below cameraY=3.25 when on ground, visible from chase cam)
    if (cam.y > TRAIN_HEIGHT - 0.1) {
      drawQuad(ctx, fTL, fTR, bTR, bTL, colors.roof, '#64748B');
      // Center HVAC roof ridge
      const acW = halfW * 0.52;
      const acStart = Math.min(bodyEndZ, bodyStartZ + 1.5);
      const acEnd = Math.max(acStart + 0.5, bodyEndZ - 1.5);
      if (acEnd > acStart) {
        const a1 = projectPoint(cam, cx - acW, TRAIN_HEIGHT + 0.08, acStart);
        const a2 = projectPoint(cam, cx + acW, TRAIN_HEIGHT + 0.08, acStart);
        const a3 = projectPoint(cam, cx + acW, TRAIN_HEIGHT + 0.08, acEnd);
        const a4 = projectPoint(cam, cx - acW, TRAIN_HEIGHT + 0.08, acEnd);
        drawQuad(ctx, a1, a2, a3, a4, '#94A3B8');
      }
    }

    // Front face of the train car (only if front edge is in front of near clip)
    if (obs.zStart + rampLen >= NEAR_Z) {
      // Undercarriage shadow / bogie
      const uTL = projectPoint(cam, cx - halfW + 0.12, 0.25, bodyStartZ);
      const uTR = projectPoint(cam, cx + halfW - 0.12, 0.25, bodyStartZ);
      const uBR = projectPoint(cam, cx + halfW - 0.12, 0.04, bodyStartZ);
      const uBL = projectPoint(cam, cx - halfW + 0.12, 0.04, bodyStartZ);
      drawQuad(ctx, uTL, uTR, uBR, uBL, '#0F172A');

      // Main front cab panel
      drawQuad(ctx, fTL, fTR, fBR, fBL, colors.body, '#0F172A');

      // Horizontal accent stripe
      const fsTL = projectPoint(cam, cx - halfW, 1.08, bodyStartZ);
      const fsTR = projectPoint(cam, cx + halfW, 1.08, bodyStartZ);
      const fsBR = projectPoint(cam, cx + halfW, 0.84, bodyStartZ);
      const fsBL = projectPoint(cam, cx - halfW, 0.84, bodyStartZ);
      drawQuad(ctx, fsTL, fsTR, fsBR, fsBL, colors.stripe);

      // Tinted split windshield
      const wTop = TRAIN_HEIGHT - 0.28;
      const wBot = 1.24;
      for (const side of [-1, 1]) {
        const wx0 = side < 0 ? cx - halfW + 0.16 : cx + 0.08;
        const wx1 = side < 0 ? cx - 0.08 : cx + halfW - 0.16;
        const w1 = projectPoint(cam, wx0, wTop, bodyStartZ);
        const w2 = projectPoint(cam, wx1, wTop, bodyStartZ);
        const w3 = projectPoint(cam, wx1, wBot, bodyStartZ);
        const w4 = projectPoint(cam, wx0, wBot, bodyStartZ);
        drawQuad(ctx, w1, w2, w3, w4, '#0F172A', '#334155');
      }

      // Twin headlights
      const isMoving = obs.kind === 'MOVING_TRAIN';
      const pulse = isMoving ? 0.8 + Math.sin(time * 16) * 0.2 : 0.9;
      for (const hx of [cx - halfW + 0.34, cx + halfW - 0.34]) {
        const hp = projectPoint(cam, hx, 0.56, bodyStartZ);
        const hr = Math.max(2, 0.15 * hp.scale);

        if (isMoving) {
          // Bright oncoming train headlight beam halo
          const glow = ctx.createRadialGradient(hp.sx, hp.sy, hr * 0.2, hp.sx, hp.sy, hr * 3.6);
          glow.addColorStop(0, `rgba(254, 249, 195, ${0.95 * pulse})`);
          glow.addColorStop(0.45, `rgba(250, 204, 21, ${0.38 * pulse})`);
          glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(hp.sx, hp.sy, hr * 3.6, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = isMoving ? '#FEF9C3' : '#FDE047';
        ctx.beginPath();
        ctx.arc(hp.sx, hp.sy, hr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Atmospheric haze overlay for far trains
      if (fog > 0.02) {
        drawQuad(ctx, fTL, fTR, fBR, fBL, `rgba(226, 232, 240, ${fog})`);
      }
    }
  }

  // Boarding ramp in front of RAMP_TRAIN
  if (hasRamp) {
    const rStartZ = Math.max(NEAR_Z, obs.zStart);
    const rEndZ = Math.min(FAR_Z, obs.zStart + rampLen);
    if (rEndZ > rStartZ) {
      const startY = ((rStartZ - obs.zStart) / rampLen) * TRAIN_HEIGHT;
      const endY = ((rEndZ - obs.zStart) / rampLen) * TRAIN_HEIGHT;

      const r1 = projectPoint(cam, cx - halfW + 0.06, startY + 0.02, rStartZ);
      const r2 = projectPoint(cam, cx + halfW - 0.06, startY + 0.02, rStartZ);
      const r3 = projectPoint(cam, cx + halfW - 0.06, endY + 0.02, rEndZ);
      const r4 = projectPoint(cam, cx - halfW + 0.06, endY + 0.02, rEndZ);

      drawQuad(ctx, r1, r2, r3, r4, '#F59E0B', '#78350F');

      // Chevron stripes up the ramp
      for (let s = 0.22; s <= 0.78; s += 0.28) {
        const sz0 = obs.zStart + s * rampLen;
        const sz1 = sz0 + 0.35;
        if (sz0 < NEAR_Z || sz1 > FAR_Z) continue;
        const sy0 = s * TRAIN_HEIGHT + 0.03;
        const sy1 = ((sz1 - obs.zStart) / rampLen) * TRAIN_HEIGHT + 0.03;
        const c1 = projectPoint(cam, cx - halfW + 0.26, sy0, sz0);
        const c2 = projectPoint(cam, cx + halfW - 0.26, sy0, sz0);
        const c3 = projectPoint(cam, cx + halfW - 0.26, sy1, sz1);
        const c4 = projectPoint(cam, cx - halfW + 0.26, sy1, sz1);
        drawQuad(ctx, c1, c2, c3, c4, '#FEF08A');
      }
    }
  }
}

function drawCoin(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  coin: Coin,
  time: number
): void {
  if (coin.collected || coin.z < NEAR_Z || coin.z > FAR_Z) return;

  const bob = Math.sin(time * 5.2 + coin.z * 0.4) * 0.08;
  const p = projectPoint(cam, coin.x, coin.y + bob, coin.z);
  const r = Math.max(2, 0.34 * p.scale);

  // Drop shadow on ground or train roof below
  const shadowBaseY = coin.y > TRAIN_HEIGHT - 0.2 ? TRAIN_HEIGHT + 0.03 : 0.03;
  const sp = projectPoint(cam, coin.x, shadowBaseY, coin.z);
  const sr = Math.max(1.5, 0.26 * sp.scale);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
  ctx.beginPath();
  ctx.ellipse(sp.sx, sp.sy, sr, sr * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  // Spinning coin width modulation
  const spin = Math.abs(Math.cos(time * 4.5 + coin.z * 0.35));
  const rx = Math.max(r * 0.22, r * spin);

  // Outer gold rim
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.ellipse(p.sx, p.sy, rx, r, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bright gold face
  ctx.fillStyle = '#FDE047';
  ctx.beginPath();
  ctx.ellipse(p.sx, p.sy, rx * 0.78, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();

  // Inner specular highlight bar
  if (rx > r * 0.45) {
    ctx.fillStyle = '#FEF9C3';
    ctx.fillRect(p.sx - rx * 0.16, p.sy - r * 0.42, rx * 0.32, r * 0.84);
  }
}

function drawRunner(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  runner: RunnerState,
  time: number,
  isCrashing: boolean
): void {
  const rx = runner.visualX;
  const ry = runner.y;
  const rz = RUNNER_Z;

  // Ground/Roof shadow directly beneath runner
  const shadowY = runner.groundY + 0.03;
  const airHeight = Math.max(0, ry - runner.groundY);
  const shadowScale = Math.max(0.45, 1 - airHeight * 0.18);
  const shP = projectPoint(cam, rx, shadowY, rz);
  const shR = 0.52 * shP.scale * shadowScale;
  ctx.fillStyle = `rgba(15, 23, 42, ${0.46 * shadowScale})`;
  ctx.beginPath();
  ctx.ellipse(shP.sx, shP.sy, shR, shR * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stumble blink visual feedback
  if (runner.stumbleTimer > 0 && Math.floor(time * 20) % 2 === 0 && !isCrashing) {
    ctx.save();
    ctx.globalAlpha = 0.6;
  } else {
    ctx.save();
  }

  const baseP = projectPoint(cam, rx, ry, rz);
  const s = baseP.scale;

  ctx.translate(baseP.sx, baseP.sy);
  ctx.rotate(runner.tilt);

  if (runner.isRolling) {
    // Compact low rolling tuck silhouette
    const rollSpin = Math.sin(time * 24) * 0.15;
    ctx.rotate(rollSpin);

    // Tucked legs/sneakers
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(-0.36 * s, -0.45 * s, 0.72 * s, 0.42 * s, 0.16 * s);
    ctx.fill();

    // Hoodie curled torso
    ctx.fillStyle = '#0284C7';
    ctx.beginPath();
    ctx.ellipse(0, -0.44 * s, 0.38 * s, 0.32 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Orange backpack on top of tuck
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.roundRect(-0.22 * s, -0.68 * s, 0.44 * s, 0.3 * s, 0.1 * s);
    ctx.fill();

    // Cap tucked down
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(0, -0.66 * s, 0.19 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    return;
  }

  const stride = runner.isJumping ? 0.55 : Math.sin(runner.stridePhase);
  const bounce = runner.isJumping ? 0 : Math.abs(Math.cos(runner.stridePhase)) * 0.06 * s;

  // Left & Right articulated legs + sneakers
  const leftLegY = Math.max(0, stride) * 0.24 * s;
  const rightLegY = Math.max(0, -stride) * 0.24 * s;

  // Left leg
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.roundRect(-0.25 * s, -0.68 * s - leftLegY * 0.4, 0.19 * s, 0.56 * s - leftLegY * 0.3, 0.06 * s);
  ctx.fill();
  // Left sneaker + bright sole
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.roundRect(-0.27 * s, -0.17 * s - leftLegY, 0.22 * s, 0.16 * s, 0.05 * s);
  ctx.fill();
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(-0.26 * s, -0.06 * s - leftLegY, 0.2 * s, 0.05 * s);

  // Right leg
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.roundRect(0.06 * s, -0.68 * s - rightLegY * 0.4, 0.19 * s, 0.56 * s - rightLegY * 0.3, 0.06 * s);
  ctx.fill();
  // Right sneaker + bright sole
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.roundRect(0.05 * s, -0.17 * s - rightLegY, 0.22 * s, 0.16 * s, 0.05 * s);
  ctx.fill();
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(0.06 * s, -0.06 * s - rightLegY, 0.2 * s, 0.05 * s);

  // Animated swinging arms
  const armSwing = runner.isJumping ? -0.45 : stride * 0.28;
  ctx.fillStyle = '#0EA5E9';
  // Left arm
  ctx.save();
  ctx.translate(-0.3 * s, -1.24 * s - bounce);
  ctx.rotate(-armSwing - (runner.isJumping ? 0.5 : 0));
  ctx.beginPath();
  ctx.roundRect(-0.09 * s, 0, 0.15 * s, 0.48 * s, 0.06 * s);
  ctx.fill();
  ctx.restore();

  // Right arm
  ctx.save();
  ctx.translate(0.3 * s, -1.24 * s - bounce);
  ctx.rotate(armSwing + (runner.isJumping ? 0.5 : 0));
  ctx.beginPath();
  ctx.roundRect(-0.06 * s, 0, 0.15 * s, 0.48 * s, 0.06 * s);
  ctx.fill();
  ctx.restore();

  // Hoodie torso
  ctx.fillStyle = '#0284C7';
  ctx.beginPath();
  ctx.roundRect(-0.28 * s, -1.3 * s - bounce, 0.56 * s, 0.66 * s, 0.12 * s);
  ctx.fill();

  // Backpack on runner's back (iconic behind-the-runner silhouette)
  ctx.fillStyle = '#F97316';
  ctx.beginPath();
  ctx.roundRect(-0.21 * s, -1.24 * s - bounce, 0.42 * s, 0.48 * s, 0.09 * s);
  ctx.fill();
  ctx.fillStyle = '#EA580C';
  ctx.beginPath();
  ctx.roundRect(-0.16 * s, -1.04 * s - bounce, 0.32 * s, 0.22 * s, 0.05 * s);
  ctx.fill();

  // Hood / Head + Backwards Cap
  ctx.fillStyle = '#FDBA74';
  ctx.beginPath();
  ctx.arc(0, -1.46 * s - bounce, 0.19 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.arc(0, -1.5 * s - bounce, 0.2 * s, Math.PI, Math.PI * 2);
  ctx.fill();
  // Cap back strap
  ctx.fillStyle = '#B91C1C';
  ctx.fillRect(-0.13 * s, -1.49 * s - bounce, 0.26 * s, 0.06 * s);

  ctx.restore();
}

function drawParticlesAndPops(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  particles: Particle[],
  pops: FloatingPop[]
): void {
  for (const pt of particles) {
    if (pt.z < NEAR_Z || pt.z > FAR_Z) continue;
    const p = projectPoint(cam, pt.x, pt.y, pt.z);
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    const rad = Math.max(1.5, pt.size * p.scale);
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const pop of pops) {
    if (pop.z < NEAR_Z || pop.z > FAR_Z) continue;
    const p = projectPoint(cam, pop.x, pop.y, pop.z);
    const alpha = Math.max(0, pop.life / pop.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${Math.max(14, Math.round(0.36 * p.scale))}px Outfit, sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.lineWidth = 4;
    ctx.strokeText(pop.text, p.sx, p.sy);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, p.sx, p.sy);
    ctx.restore();
  }
}

function drawSpeedLines(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  speedMultiplier: number,
  time: number
): void {
  if (speedMultiplier < 1.28) return;
  const intensity = Math.min(0.35, (speedMultiplier - 1.28) * 0.35);
  ctx.save();
  ctx.strokeStyle = `rgba(255, 255, 255, ${intensity})`;
  ctx.lineWidth = 1.5;

  const cx = width * 0.5;
  const cy = height * 0.38;
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 + Math.sin(time * 2 + i) * 0.04;
    const innerR = Math.min(width, height) * (0.42 + ((i * 17 + time * 12) % 10) * 0.02);
    const outerR = innerR + 48;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
    ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderFrame(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { width, height, runner, obstacles, coins, particles, pops, time } = state;

  const cam: Camera = {
    x: runner.visualX * 0.42 + state.shakeX,
    y: 3.25 + runner.y * 0.42 + state.shakeY,
    z: 0,
    horizonY: height * 0.36,
    centerX: width * 0.5,
    focalLength: Math.min(width * 0.82, height * 0.78),
  };

  drawSkyAndCity(ctx, cam, width, height);
  drawTrackAndEnvironment(ctx, cam, state.distance);

  // Depth-sort all world entities back-to-front (painter's algorithm)
  type DrawItem =
    | { type: 'OBS'; sortZ: number; obs: Obstacle }
    | { type: 'COIN'; sortZ: number; coin: Coin }
    | { type: 'RUNNER'; sortZ: number };

  const items: DrawItem[] = [];
  const runnerOnRoof = runner.y >= TRAIN_HEIGHT - 0.35;

  for (const obs of obstacles) {
    if (obs.zEnd < NEAR_Z || obs.zStart > FAR_Z) continue;
    let sortZ = obs.zStart;
    // If runner is surfing on top of a train, ensure train renders BEFORE the runner
    if (
      runnerOnRoof &&
      (obs.kind === 'PARKED_TRAIN' || obs.kind === 'RAMP_TRAIN' || obs.kind === 'MOVING_TRAIN') &&
      obs.zStart <= RUNNER_Z + 0.6 &&
      obs.zEnd >= RUNNER_Z - 0.6
    ) {
      sortZ = RUNNER_Z + 0.5;
    } else if (
      (obs.kind === 'PARKED_TRAIN' || obs.kind === 'RAMP_TRAIN' || obs.kind === 'MOVING_TRAIN') &&
      obs.zStart < RUNNER_Z &&
      obs.zEnd > RUNNER_Z
    ) {
      // Lateral train beside runner: keep runner cleanly visible when laterally closer to cam
      const obsDistFromCam = Math.abs(laneToX(obs.lane) - cam.x);
      const runnerDistFromCam = Math.abs(runner.visualX - cam.x);
      sortZ = obsDistFromCam > runnerDistFromCam ? RUNNER_Z + 0.25 : RUNNER_Z - 0.25;
    }
    items.push({ type: 'OBS', sortZ, obs });
  }

  for (const coin of coins) {
    if (coin.collected || coin.z < NEAR_Z || coin.z > FAR_Z) continue;
    items.push({ type: 'COIN', sortZ: coin.z, coin });
  }

  items.push({ type: 'RUNNER', sortZ: RUNNER_Z });
  items.sort((a, b) => b.sortZ - a.sortZ);

  for (const item of items) {
    if (item.type === 'OBS') {
      const o = item.obs;
      if (o.kind === 'LOW_BARRIER') {
        drawLowBarrier(ctx, cam, o);
      } else if (o.kind === 'HIGH_BARRIER') {
        drawHighBarrier(ctx, cam, o);
      } else {
        drawTrain(ctx, cam, o, time);
      }
    } else if (item.type === 'COIN') {
      drawCoin(ctx, cam, item.coin, time);
    } else {
      drawRunner(ctx, cam, runner, time, state.isCrashing);
    }
  }

  drawParticlesAndPops(ctx, cam, particles, pops);
  drawSpeedLines(ctx, width, height, state.speedMultiplier, time);
}
