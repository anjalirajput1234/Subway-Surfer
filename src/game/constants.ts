export const LANE_WIDTH = 2.45;
export const RUNNER_Z = 6.5;
export const FAR_Z = 145;
export const DESPAWN_Z = -8;

export const BASE_SPEED = 24; // World units per second
export const MAX_SPEED = 56;
export const SPEED_ACCEL = 0.42; // Speed increase per second

export const TRAIN_HEIGHT = 2.25;
export const TRAIN_WIDTH = 1.92;
export const LOW_BARRIER_HEIGHT = 1.05;
export const HIGH_BARRIER_BOTTOM = 1.15;
export const HIGH_BARRIER_TOP = 2.55;
export const RAMP_LENGTH = 5.5;

export const RUNNER_STAND_HEIGHT = 1.65;
export const RUNNER_ROLL_HEIGHT = 0.78;
export const RUNNER_RADIUS_X = 0.46;

export const JUMP_VELOCITY = 14.8;
export const GRAVITY = 38.0;
export const FAST_FALL_GRAVITY = 88.0;
export const ROLL_DURATION = 0.68;

export const BEST_SCORE_STORAGE_KEY = 'my_subway_surfer_best_score_v1';
export const MUTE_STORAGE_KEY = 'my_subway_surfer_muted_v1';

export function laneToX(lane: number): number {
  return lane * LANE_WIDTH;
}
