import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Coins,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from './game/audio';
import { SubwayGameEngine } from './game/engine';
import type { HudSnapshot } from './game/types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SubwayGameEngine | null>(null);
  const swipeOriginRef = useRef<{ x: number; y: number; handled: boolean } | null>(null);

  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [hud, setHud] = useState<HudSnapshot>(() => ({
    phase: 'TITLE_MENU',
    score: 0,
    bestScore: 0,
    coins: 0,
    distance: 0,
    speedMultiplier: 1.0,
    stumbleActive: false,
    isNewBest: false,
    crashReason: '',
  }));

  // Initialize game engine & animation loop once
  useEffect(() => {
    const engine = new SubwayGameEngine((snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    setHud(engine.getHudSnapshot());

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      engine.update(dt);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const logicalW = canvas.width / dpr;
          const logicalH = canvas.height / dpr;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          engine.render(ctx, logicalW, logicalH);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    const handleResize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    rafId = requestAnimationFrame(loop);

    const handleVisibility = () => {
      if (document.hidden && engineRef.current?.phase === 'PLAYING') {
        engineRef.current.togglePause();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const handleStartOrRestart = useCallback(() => {
    engineRef.current?.startNewRun();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = !soundEngine.isMuted();
    soundEngine.setMuted(next);
    setMuted(next);
  }, []);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        engine.moveLane(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        engine.moveLane(1);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (engine.phase === 'PLAYING') {
          engine.jump();
        }
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        engine.roll();
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (engine.phase === 'TITLE_MENU' || engine.phase === 'GAME_OVER') {
          engine.startNewRun();
        } else if (engine.phase === 'PLAYING') {
          engine.jump();
        } else if (engine.phase === 'PAUSED') {
          engine.togglePause();
        }
      } else if (e.code === 'Enter') {
        if (engine.phase === 'TITLE_MENU' || engine.phase === 'GAME_OVER') {
          e.preventDefault();
          engine.startNewRun();
        } else if (engine.phase === 'PAUSED') {
          e.preventDefault();
          engine.togglePause();
        }
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        if (engine.phase === 'PLAYING' || engine.phase === 'PAUSED') {
          e.preventDefault();
          engine.togglePause();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const processSwipeDelta = (dx: number, dy: number) => {
    const engine = engineRef.current;
    if (!engine || engine.phase !== 'PLAYING') return false;
    const threshold = 24;
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return false;

    if (Math.abs(dx) > Math.abs(dy)) {
      engine.moveLane(dx > 0 ? 1 : -1);
    } else if (dy < 0) {
      engine.jump();
    } else {
      engine.roll();
    }
    return true;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 0) return;
    const t = e.touches[0];
    swipeOriginRef.current = { x: t.clientX, y: t.clientY, handled: false };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const origin = swipeOriginRef.current;
    if (!origin || origin.handled || e.touches.length === 0) return;
    const t = e.touches[0];
    if (processSwipeDelta(t.clientX - origin.x, t.clientY - origin.y)) {
      origin.handled = true;
    }
  };

  const handleTouchEnd = () => {
    swipeOriginRef.current = null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    swipeOriginRef.current = { x: e.clientX, y: e.clientY, handled: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    const origin = swipeOriginRef.current;
    if (!origin || origin.handled) return;
    if (processSwipeDelta(e.clientX - origin.x, e.clientY - origin.y)) {
      origin.handled = true;
    }
  };

  const handlePointerUp = () => {
    swipeOriginRef.current = null;
  };

  const isPlayingOrPaused = hud.phase === 'PLAYING' || hud.phase === 'PAUSED' || hud.phase === 'CRASHING';

  return (
    <main className="relative w-full h-[100dvh] overflow-hidden bg-slate-950 select-none">
      {/* Full-viewport 3D Perspective Canvas */}
      <canvas
        ref={canvasRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="block w-full h-full touch-none cursor-pointer"
        aria-label="My Subway Surfer Game Canvas"
      />

      {/* Top HUD Bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between p-4 sm:p-6">
        {/* Top-Left Functional Controls */}
        <div className="pointer-events-auto flex items-center gap-2.5">
          {isPlayingOrPaused && (
            <button
              type="button"
              onClick={handleTogglePause}
              aria-label={hud.phase === 'PAUSED' ? 'Resume game' : 'Pause game'}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-950/75 text-white border border-white/15 backdrop-blur-sm transition-transform duration-150 hover:bg-slate-900 active:scale-95 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {hud.phase === 'PAUSED' ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-950/75 text-white border border-white/15 backdrop-blur-sm transition-transform duration-150 hover:bg-slate-900 active:scale-95 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {muted ? <VolumeX className="h-5 w-5 text-slate-300" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>

        {/* Top-Right Live Score & Metrics */}
        {hud.phase !== 'TITLE_MENU' && (
          <div className="flex flex-col items-end gap-1 rounded-xl bg-slate-950/70 px-4 py-2.5 border border-white/15 backdrop-blur-sm text-right">
            <div className="font-score text-2xl sm:text-4xl font-bold tracking-tight text-white leading-none">
              {hud.score.toLocaleString()}
            </div>
            <div className="flex items-center gap-3 text-xs sm:text-sm font-medium text-slate-200">
              <span className="inline-flex items-center gap-1 font-score text-amber-300">
                <Coins className="h-3.5 w-3.5 text-amber-400" />
                {hud.coins}
              </span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="font-score text-sky-300">{hud.speedMultiplier.toFixed(1)}x</span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="font-score text-slate-300">
                Best {Math.max(hud.bestScore, hud.score).toLocaleString()}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Stumble Recovery Warning */}
      {hud.phase === 'PLAYING' && hud.stumbleActive && (
        <div className="pointer-events-none absolute inset-x-0 top-24 flex justify-center z-10 px-4">
          <div className="rounded-lg bg-amber-500/95 px-4 py-1.5 text-xs sm:text-sm font-bold text-slate-950 shadow-lg">
            Stumbled — avoid another hit!
          </div>
        </div>
      )}

      {/* Title Menu Overlay */}
      {hud.phase === 'TITLE_MENU' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-950/88 border border-white/15 p-6 sm:p-8 shadow-2xl text-center">
            <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-white [text-wrap:balance]">
              My Subway Surfer
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-slate-300">
              Switch tracks, leap barriers, roll under signals, and surf train roofs as speed climbs.
            </p>

            {hud.bestScore > 0 && (
              <div className="mt-5 flex items-center justify-center gap-2 text-sm font-semibold text-amber-300">
                <Trophy className="h-4 w-4 text-amber-400" />
                <span className="font-score">Personal Best: {hud.bestScore.toLocaleString()}</span>
              </div>
            )}

            {/* Controls Reference */}
            <div className="mt-6 grid grid-cols-2 gap-3 text-left text-xs sm:text-sm text-slate-200 border-t border-b border-white/10 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 border border-white/10">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
                <span>Change lanes / Swipe</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 border border-white/10">
                  <ArrowUp className="h-4 w-4" />
                </span>
                <span>Jump barriers / Swipe up</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 border border-white/10">
                  <ArrowDown className="h-4 w-4" />
                </span>
                <span>Roll under / Fast-fall</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 border border-white/10 font-score text-xs font-bold">
                  P
                </span>
                <span>Pause anytime</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStartOrRestart}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-6 py-3.5 text-base font-bold text-slate-950 shadow-lg transition-transform duration-150 hover:bg-amber-300 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current" />
              Start Run
            </button>
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {hud.phase === 'PAUSED' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-950/92 border border-white/15 p-6 sm:p-7 shadow-2xl text-center">
            <h2 className="font-display text-3xl font-extrabold text-white">Paused</h2>
            <p className="mt-1.5 text-sm text-slate-300 font-score">
              Score {hud.score.toLocaleString()} · {hud.coins} Coins
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleTogglePause}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-base font-bold text-slate-950 transition-transform duration-150 hover:bg-amber-300 active:scale-[0.98]"
              >
                <Play className="h-5 w-5 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={handleStartOrRestart}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 px-5 py-3 text-base font-semibold text-white border border-white/10 transition-colors duration-150 hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                Restart Run
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {hud.phase === 'GAME_OVER' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-950/92 border border-white/15 p-6 sm:p-8 shadow-2xl text-center">
            {hud.isNewBest && (
              <div className="mb-2 inline-flex items-center gap-1.5 text-sm font-bold text-amber-300">
                <Trophy className="h-4 w-4 text-amber-400" />
                New High Score
              </div>
            )}
            <h2 className="font-display text-3xl sm:text-4xl font-black text-white">
              Run Over
            </h2>
            {hud.crashReason && (
              <p className="mt-1 text-sm text-slate-300">{hud.crashReason}</p>
            )}

            <div className="mt-5 rounded-xl bg-slate-900/90 border border-white/10 p-4">
              <div className="text-xs font-medium text-slate-400">Final Score</div>
              <div className="mt-1 font-score text-4xl font-bold text-white">
                {hud.score.toLocaleString()}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-slate-900/70 border border-white/10 px-2 py-3">
                <div className="text-xs text-slate-400">Coins</div>
                <div className="mt-0.5 font-score text-lg font-bold text-amber-300">
                  {hud.coins}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/70 border border-white/10 px-2 py-3">
                <div className="text-xs text-slate-400">Distance</div>
                <div className="mt-0.5 font-score text-lg font-bold text-sky-300">
                  {hud.distance}m
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/70 border border-white/10 px-2 py-3">
                <div className="text-xs text-slate-400">Best</div>
                <div className="mt-0.5 font-score text-lg font-bold text-white">
                  {hud.bestScore.toLocaleString()}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStartOrRestart}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-6 py-3.5 text-base font-bold text-slate-950 shadow-lg transition-transform duration-150 hover:bg-amber-300 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap"
            >
              <RotateCcw className="h-5 w-5" />
              Play Again
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
