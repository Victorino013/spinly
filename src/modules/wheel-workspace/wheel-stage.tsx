"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Settings } from "lucide-react";
import {
  playPostSpinSound,
  playSpinTick,
  speakWinner,
  stopSound,
  unlockAudio,
} from "@/modules/audio-engine";
import {
  computeWheelSlices,
  hasCrossedSliceBoundary,
  resolveSliceAtPointer,
  sampleSpinAngle,
  stepFlapperPhysics,
  type FlapperState,
} from "@/modules/wheel-engine";
import { renderWheelFrame } from "@/modules/wheel-renderer";
import { useWheelStore } from "@/modules/wheel-store";
import {
  cancelWinnerEffects,
  triggerWinnerEffect,
} from "@/modules/winner-effects";

export function WheelStage() {
  const entries = useWheelStore((s) => s.entries);
  const wheelAngle = useWheelStore((s) => s.wheelAngle);
  const isSpinning = useWheelStore((s) => s.isSpinning);
  const activePlan = useWheelStore((s) => s.activePlan);
  const startSpin = useWheelStore((s) => s.startSpin);
  const completeSpin = useWheelStore((s) => s.completeSpin);
  const openSettings = useWheelStore((s) => s.openSettings);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveAngleRef = useRef<number>(wheelAngle);
  const flapperRef = useRef<FlapperState>({ angle: 0, velocity: 0 });
  const maxFlapperDeflectionRef = useRef<number>(0);

  const [canvasSize, setCanvasSize] = useState<number>(480);
  const [dpr, setDpr] = useState<number>(1);
  const [liveSliceId, setLiveSliceId] = useState<string | null>(null);

  const slices = useMemo(() => computeWheelSlices(entries), [entries]);

  useEffect(() => {
    if (!isSpinning) {
      liveAngleRef.current = wheelAngle;
    }
  }, [wheelAngle, isSpinning]);

  useEffect(() => {
    return () => {
      stopSound();
      cancelWinnerEffects();
    };
  }, []);

  useEffect(() => {
    const updateDpr = () => {
      setDpr(Math.max(1, window.devicePixelRatio || 1));
    };
    updateDpr();

    const container = stageRef.current;
    if (!container) return;

    const observer = new ResizeObserver((entriesList) => {
      const rect = entriesList[0]?.contentRect;
      if (!rect) return;
      const available = Math.min(rect.width, rect.height, 580);
      setCanvasSize(Math.max(260, Math.floor(available)));
      updateDpr();
    });

    observer.observe(container);
    window.addEventListener("resize", updateDpr);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateDpr);
    };
  }, []);

  const paintAtAngle = useCallback(
    (angle: number, spinning: boolean, flapperAngle = 0) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      renderWheelFrame(
        canvas,
        { size: canvasSize, dpr },
        {
          slices,
          wheelAngle: angle,
          isSpinning: spinning,
          flapperAngle,
        },
      );
      canvas.dataset.wheelAngle = String(angle);
      canvas.dataset.flapperAngle = String(flapperAngle);
      canvas.dataset.maxFlapperAngle = String(maxFlapperDeflectionRef.current);

      const pointed = resolveSliceAtPointer(slices, angle);
      const nextId = pointed ? pointed.entry.id : null;
      setLiveSliceId((prev) => (prev === nextId ? prev : nextId));
    },
    [canvasSize, dpr, slices],
  );

  useEffect(() => {
    if (activePlan) return;
    paintAtAngle(wheelAngle, false, 0);

    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled && !useWheelStore.getState().activePlan) {
          paintAtAngle(useWheelStore.getState().wheelAngle, false, 0);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [wheelAngle, activePlan, paintAtAngle]);

  // Execute easeOutQuint suspense physics, mechanical flapper spring, and post-spin orchestration
  useEffect(() => {
    if (!activePlan) return;

    let rafId = 0;
    const startTimestamp = performance.now();
    let prevTimestamp = startTimestamp;
    let prevAngle = activePlan.initialAngle;
    flapperRef.current = { angle: 0, velocity: 0 };
    maxFlapperDeflectionRef.current = 0;

    const step = (now: number) => {
      const elapsed = now - startTimestamp;
      const dtSeconds = Math.max(0.001, (now - prevTimestamp) / 1000);
      prevTimestamp = now;

      const sample = sampleSpinAngle(activePlan, elapsed);
      const crossed = hasCrossedSliceBoundary(slices, prevAngle, sample.angle);

      if (crossed) {
        const { spinSound, spinVolume } =
          useWheelStore.getState().soundSettings;
        playSpinTick(spinSound, spinVolume);
      }

      flapperRef.current = stepFlapperPhysics(flapperRef.current, {
        slices,
        wheelAngle: sample.angle,
        angularVelocity: sample.angularVelocity,
        crossedBoundary: crossed,
        dtSeconds,
      });

      if (flapperRef.current.angle > maxFlapperDeflectionRef.current) {
        maxFlapperDeflectionRef.current = flapperRef.current.angle;
      }

      prevAngle = sample.angle;
      liveAngleRef.current = sample.angle;

      if (sample.done) {
        flapperRef.current = { angle: 0, velocity: 0 };
        paintAtAngle(activePlan.targetAngle, false, 0);

        const wonEntry = completeSpin(activePlan.targetAngle);
        const { soundSettings, winnerEffects } = useWheelStore.getState();

        playPostSpinSound(
          soundSettings.postSpinSound,
          soundSettings.postSpinVolume,
        );

        if (soundSettings.speakWinner && wonEntry) {
          speakWinner(wonEntry.text, soundSettings.postSpinVolume);
        }

        if (winnerEffects.enabled && winnerEffects.animate) {
          triggerWinnerEffect(winnerEffects);
        }
        return;
      }

      paintAtAngle(sample.angle, true, flapperRef.current.angle);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [activePlan, slices, paintAtAngle, completeSpin]);

  const currentPointedSlice = useMemo(() => {
    if (liveSliceId) {
      const match = slices.find((s) => s.entry.id === liveSliceId);
      if (match) return match;
    }
    return resolveSliceAtPointer(slices, wheelAngle);
  }, [slices, liveSliceId, wheelAngle]);

  const canSpin = slices.length > 0 && !isSpinning;

  const handleTriggerSpin = () => {
    if (!canSpin) return;
    void unlockAudio();
    stopSound();
    cancelWinnerEffects();
    startSpin();
  };

  return (
    <section
      aria-label="Escenario de la ruleta"
      className="relative flex flex-1 flex-col items-center justify-center px-4 py-6 sm:px-8 lg:py-8"
      style={{
        background:
          "radial-gradient(circle at 50% 48%, rgba(30, 34, 46, 0.45) 0%, rgba(9, 9, 11, 0) 68%)",
      }}
    >
      {/* Accessible Wheel Settings trigger right beside the wheel */}
      <div className="mb-3 flex w-full max-w-[580px] justify-end lg:absolute lg:top-6 lg:right-6 lg:mb-0 lg:w-auto">
        <button
          type="button"
          data-testid="wheel-settings-button"
          disabled={isSpinning}
          onClick={() => {
            void unlockAudio();
            openSettings();
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-[#252936] bg-[#13161E]/90 px-3.5 py-2 text-xs font-medium text-[#D5D8E2] transition-colors hover:border-[#353A4C] hover:bg-[#1B1F2B] hover:text-[#F4F4F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Settings className="h-3.5 w-3.5 text-[#9498A6]" />
          <span>Ajustes de la ruleta</span>
        </button>
      </div>

      <div
        ref={stageRef}
        className="flex aspect-square w-full max-w-[560px] items-center justify-center"
      >
        <div className="relative flex items-center justify-center">
          <canvas
            ref={canvasRef}
            data-testid="wheel-canvas"
            style={{ width: `${canvasSize}px`, height: `${canvasSize}px` }}
            onClick={handleTriggerSpin}
            className={`block select-none rounded-full transition-opacity ${
              canSpin ? "cursor-pointer" : "cursor-default"
            }`}
            aria-label="Ruleta de opciones. Haz clic para girar."
          />
        </div>
      </div>

      {/* Live indicator readout synchronized with fixed 0 rad pointer */}
      <div className="mt-4 flex min-h-9 items-center gap-2.5 rounded-full border border-[#232631] bg-[#111319]/90 px-4 py-1.5 text-sm">
        <span className="text-[#8E93A4]">Puntero actual:</span>
        {currentPointedSlice ? (
          <span
            data-testid="pointer-readout"
            data-entry-id={currentPointedSlice.entry.id}
            className="inline-flex items-center gap-2 font-medium text-[#F4F4F6]"
          >
            <span
              className="h-2.5 w-2.5 rounded-full ring-1 ring-white/25"
              style={{ backgroundColor: currentPointedSlice.entry.color }}
            />
            <span className="max-w-[220px] truncate sm:max-w-[300px]">
              {currentPointedSlice.entry.text}
            </span>
          </span>
        ) : (
          <span data-testid="pointer-readout" className="text-[#7E8394]">
            Sin opciones activas
          </span>
        )}
      </div>
    </section>
  );
}
